#!/usr/bin/env bash
# ==============================================================================
# EZSIGN UNIFIED ECOSYSTEM CONTROLLER (ezsign-ctl)
# ==============================================================================
# Script orkestrator terpadu untuk mengelola seluruh ekosistem backend EzSign:
#   1. Database (TimescaleDB / PostgreSQL via Docker)
#   2. Message Broker (RabbitMQ Server)
#   3. State & Cache Store (Redis Server)
#   4. Blockchain Ledger (Hyperledger Besu 6-Node QBFT Cluster)
#   5. Key Management Service (HashiCorp Vault KMS + vault-ethereum)
#   6. Middleware API (Fastify Port 3000)
#   7. Transaction Worker (RabbitMQ Multi-Queue Worker)
#
# Penggunaan:
#   ./ezsign-ctl.sh start      - Jalankan semua layanan secara berurutan
#   ./ezsign-ctl.sh stop       - Hentikan layanan aplikasi, KMS, dan Besu
#   ./ezsign-ctl.sh stop --all - Hentikan seluruh layanan termasuk Docker DB
#   ./ezsign-ctl.sh restart    - Muat ulang seluruh layanan
#   ./ezsign-ctl.sh status     - Tampilkan dashboard status kesehatan & block height
#   ./ezsign-ctl.sh logs <svc> - Pantau log (worker, middleware, vault, besu)
# ==============================================================================

set -e

BASE_DIR="/home/ganen/ezsign-core"
BESU_DIR="/home/ganen/besu"
VAULT_PLUGINS_DIR="/home/ganen/vault-plugins"
LOG_DIR="$BASE_DIR/logs"
PID_DIR="$BASE_DIR/logs/pids"
ENV_FILE="$BASE_DIR/.env"

mkdir -p "$LOG_DIR" "$PID_DIR"

# Warna Output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
PURPLE='\033[0;35m'
CYAN='\033[0;36m'
BOLD='\033[1m'
NC='\033[0m' # No Color

# Helper log
log_info() { echo -e "${CYAN}[INFO]${NC} $1"; }
log_success() { echo -e "${GREEN}[OK]${NC} $1"; }
log_warn() { echo -e "${YELLOW}[WARN]${NC} $1"; }
log_error() { echo -e "${RED}[ERROR]${NC} $1"; }
log_header() {
    echo -e "${PURPLE}======================================================================${NC}"
    echo -e "${BOLD}${CYAN}$1${NC}"
    echo -e "${PURPLE}======================================================================${NC}"
}

# Baca .env dengan aman (menjaga nilai berspasi seperti RATE_LIMIT_WINDOW=1 minute)
load_env_file() {
    local env_path="$1"
    [ -f "$env_path" ] || return 0

    if command -v node >/dev/null 2>&1 && [ -d "$BASE_DIR/node_modules/dotenv" ]; then
        local env_exports
        env_exports="$(ENV_FILE_TO_LOAD="$env_path" NODE_PATH="$BASE_DIR/node_modules" node <<'EOF'
const fs = require("fs");
const dotenv = require("dotenv");
const parsed = dotenv.parse(fs.readFileSync(process.env.ENV_FILE_TO_LOAD, "utf8"));
for (const [k, v] of Object.entries(parsed)) {
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(k) && !(k in process.env)) {
    const escaped = String(v).replace(/'/g, "'\\''");
    console.log(`export ${k}='${escaped}'`);
  }
}
EOF
)"
        eval "$env_exports"
        return 0
    fi

    while IFS= read -r line || [ -n "$line" ]; do
        line="${line%$'\r'}"
        if [[ -z "$line" || "$line" =~ ^[[:space:]]*# ]]; then
            continue
        fi
        if [[ "$line" =~ ^[[:space:]]*([A-Za-z_][A-Za-z0-9_]*)=(.*)$ ]]; then
            local key="${BASH_REMATCH[1]}"
            local val="${BASH_REMATCH[2]}"
            val="${val#"${val%%[![:space:]]*}"}"
            if [[ "$val" =~ ^\"(.*)\"$ || "$val" =~ ^\'(.*)\'$ ]]; then
                val="${BASH_REMATCH[1]}"
            fi
            if [ -z "${!key+x}" ]; then
                export "$key=$val"
            fi
        fi
    done < "$env_path"
}

load_env_file "$ENV_FILE"

VAULT_PORT=8200
VAULT_ADDR="http://127.0.0.1:$VAULT_PORT"
RPC_URL="${BESU_RPC_URL:-http://127.0.0.1:8545}"
CHAIN_ID="${BESU_CHAIN_ID:-1337}"

# ------------------------------------------------------------------------------
# 1. DATABASE (POSTGRESQL / TIMESCALEDB)
# ------------------------------------------------------------------------------
start_db() {
    log_info "Memeriksa Database (TimescaleDB / PostgreSQL)..."
    if docker ps --format '{{.Names}}' | grep -q "^qrypscan_db_container$"; then
        log_success "Database container 'qrypscan_db_container' sudah berjalan."
    else
        log_info "Menyalakan container database via Docker Compose..."
        (cd "$BASE_DIR" && docker compose up -d db)
        # Tunggu sampai healthy
        local retries=15
        while [ $retries -gt 0 ]; do
            if docker ps --filter "name=qrypscan_db_container" --filter "health=healthy" --format '{{.Names}}' | grep -q "qrypscan_db_container"; then
                log_success "Database siap dan sehat (port 5432)."
                return 0
            fi
            sleep 1
            retries=$((retries - 1))
        done
        log_warn "Database berjalan tetapi healthcheck belum 'healthy'."
    fi
}

stop_db() {
    log_info "Menghentikan container database..."
    (cd "$BASE_DIR" && docker compose stop db) || true
    log_success "Database dihentikan."
}

# ------------------------------------------------------------------------------
# 2. RABBITMQ
# ------------------------------------------------------------------------------
start_rabbitmq() {
    log_info "Memeriksa RabbitMQ Server..."
    if systemctl is-active --quiet rabbitmq-server; then
        log_success "RabbitMQ server aktif (port 5672)."
    else
        log_info "Menyalakan RabbitMQ server via systemd..."
        sudo systemctl start rabbitmq-server || systemctl start rabbitmq-server || true
        sleep 2
        if systemctl is-active --quiet rabbitmq-server; then
            log_success "RabbitMQ server berhasil dinyalakan."
        else
            log_error "Gagal menyalakan RabbitMQ server."
            return 1
        fi
    fi
}

# ------------------------------------------------------------------------------
# 3. REDIS
# ------------------------------------------------------------------------------
start_redis() {
    log_info "Memeriksa Redis Server..."
    if systemctl is-active --quiet redis-server; then
        log_success "Redis server aktif (port 6379)."
    else
        log_info "Menyalakan Redis server via systemd..."
        sudo systemctl start redis-server || systemctl start redis-server || true
        sleep 1
        if systemctl is-active --quiet redis-server; then
            log_success "Redis server berhasil dinyalakan."
        else
            log_error "Gagal menyalakan Redis server."
            return 1
        fi
    fi
}

# ------------------------------------------------------------------------------
# 4. BESU BLOCKCHAIN (6-NODE QBFT CLUSTER)
# ------------------------------------------------------------------------------
start_besu() {
    log_info "Memeriksa Hyperledger Besu Cluster..."
    local besu_count=$(pgrep -f "besu.*--config-file" | wc -l || true)
    if [ "$besu_count" -ge 6 ]; then
        log_success "Besu cluster sudah berjalan ($besu_count node aktif)."
    else
        log_info "Menjalankan 6 node Besu QBFT cluster..."
        (cd "$BESU_DIR" && ./start_all_nodes.sh)
        log_info "Menunggu RPC Besu (port 8545) siap..."
        local max_wait=20
        local waited=0
        while [ $waited -lt $max_wait ]; do
            if curl -s -X POST --data '{"jsonrpc":"2.0","method":"net_peerCount","params":[],"id":1}' -H "Content-Type: application/json" http://127.0.0.1:8545 2>/dev/null | grep -q "result"; then
                local block=$(curl -s -X POST --data '{"jsonrpc":"2.0","method":"eth_blockNumber","params":[],"id":1}' -H "Content-Type: application/json" http://127.0.0.1:8545 | jq -r '.result')
                log_success "Besu RPC siap! Block height saat ini: $((block))"
                return 0
            fi
            sleep 1
            waited=$((waited + 1))
        done
        log_warn "Besu node diluncurkan, tetapi RPC belum merespons tepat waktu."
    fi
}

stop_besu() {
    log_info "Menghentikan semua node Besu..."
    pkill -f besu || true
    sleep 1
    pkill -9 -f besu 2>/dev/null || true
    log_success "Seluruh node Besu telah dihentikan."
}

# ------------------------------------------------------------------------------
# 5. HASHICORP VAULT KMS
# ------------------------------------------------------------------------------
start_vault() {
    log_info "Memeriksa HashiCorp Vault KMS (Persistent Storage)..."
    local vault_pid=$(pgrep -x vault | head -n 1 || true)
    local creds_file="$BASE_DIR/.vault-credentials.json"
    local config_file="$BASE_DIR/vault-config.hcl"

    # Ambil token dari .vault-credentials.json atau .env
    local root_token=""
    if [ -f "$creds_file" ]; then
        root_token=$(jq -r '.root_token // empty' "$creds_file" 2>/dev/null || true)
    fi
    if [ -z "$root_token" ]; then
        root_token=$(grep -E '^VAULT_TOKEN=' "$ENV_FILE" 2>/dev/null | cut -d '=' -f2- | tr -d '"' | tr -d "'" || true)
    fi

    export VAULT_ADDR="http://127.0.0.1:$VAULT_PORT"

    if [ -z "$vault_pid" ]; then
        log_info "Menjalankan Vault Server dengan persistent config ($config_file)..."
        nohup vault server -config="$config_file" > "$BASE_DIR/vault.log" 2>&1 &
        echo $! > "$PID_DIR/vault.pid"

        local waited=0
        while [ $waited -lt 15 ]; do
            if curl -s "$VAULT_ADDR/v1/sys/health" >/dev/null 2>&1 || curl -s "$VAULT_ADDR/v1/sys/seal-status" >/dev/null 2>&1; then
                break
            fi
            sleep 0.5
            waited=$((waited + 1))
        done
        vault_pid=$(pgrep -x vault | head -n 1 || true)
    fi

    # Cek status seal
    local seal_status=$(curl -s "$VAULT_ADDR/v1/sys/seal-status" 2>/dev/null || echo "{}")
    local is_sealed=$(echo "$seal_status" | jq -r '.sealed // false' 2>/dev/null || echo "false")
    local is_init=$(echo "$seal_status" | jq -r '.initialized // false' 2>/dev/null || echo "false")

    if [ "$is_init" == "false" ]; then
        log_info "Menginisialisasi Vault persistent pertama kali..."
        vault operator init -key-shares=1 -key-threshold=1 -format=json > "$creds_file"
        chmod 600 "$creds_file"
        root_token=$(jq -r '.root_token' "$creds_file")
        is_sealed="true"
    fi

    if [ "$is_sealed" == "true" ]; then
        log_info "Membuka segel (unseal) Vault KMS..."
        local unseal_key=$(jq -r '.unseal_keys_b64[0] // empty' "$creds_file" 2>/dev/null || true)
        if [ -n "$unseal_key" ]; then
            vault operator unseal "$unseal_key" >/dev/null 2>&1 || true
            log_success "Vault KMS berhasil di-unseal."
        else
            log_error "Kunci unseal tidak ditemukan di $creds_file!"
            return 1
        fi
    fi

    export VAULT_TOKEN="$root_token"
    echo "$root_token" > "$HOME/.vault-token" 2>/dev/null || true

    log_success "Vault KMS aktif dan siap (PID: $vault_pid, Storage: file)."
}

stop_vault() {
    log_info "Menghentikan HashiCorp Vault KMS..."
    kill -9 $(pgrep -x vault) 2>/dev/null || true
    rm -f "$PID_DIR/vault.pid"
    log_success "Vault KMS dihentikan."
}

# ------------------------------------------------------------------------------
# 6. MIDDLEWARE (FASTIFY)
# ------------------------------------------------------------------------------
start_middleware() {
    log_info "Memeriksa Fastify Middleware (port 3000)..."
    local mw_pid=$(pgrep -f "node middleware/index.js" || true)
    if [ -n "$mw_pid" ] && curl -s http://127.0.0.1:3000/health >/dev/null 2>&1; then
        log_success "Middleware sudah berjalan (PID: $mw_pid, Port: 3000)."
    else
        if [ -n "$mw_pid" ]; then kill -9 "$mw_pid" 2>/dev/null || true; fi
        log_info "Menjalankan Fastify Middleware di latar belakang..."
        (cd "$BASE_DIR" && nohup node middleware/index.js > "$BASE_DIR/middleware.log" 2>&1 & echo $! > "$PID_DIR/middleware.pid")
        
        log_info "Menunggu Fastify Middleware siap..."
        local waited=0
        while [ $waited -lt 15 ]; do
            if curl -s http://127.0.0.1:3000/health 2>/dev/null | grep -q "UP"; then
                log_success "Middleware berhasil aktif dan merespons GET /health (Status 200 OK)."
                return 0
            fi
            sleep 0.5
            waited=$((waited + 1))
        done
        log_warn "Middleware diluncurkan, periksa log dengan: ./ezsign-ctl.sh logs middleware"
    fi
}

stop_middleware() {
    log_info "Menghentikan Fastify Middleware..."
    pkill -f "node middleware/index.js" || true
    rm -f "$PID_DIR/middleware.pid"
    log_success "Middleware dihentikan."
}

# ------------------------------------------------------------------------------
# 7. TX-WORKER
# ------------------------------------------------------------------------------
start_tx_worker() {
    log_info "Memeriksa TX-Worker..."
    local worker_pid=$(pgrep -f "node tx-worker/src/index.js" || true)
    if [ -n "$worker_pid" ]; then
        log_success "TX-Worker sudah berjalan (PID: $worker_pid)."
    else
        log_info "Menjalankan TX-Worker di latar belakang..."
        (cd "$BASE_DIR" && nohup node tx-worker/src/index.js >> "$BASE_DIR/tx-worker.log" 2>&1 & echo $! > "$PID_DIR/tx-worker.pid")
        sleep 2
        local new_pid=$(pgrep -f "node tx-worker/src/index.js" || true)
        if [ -n "$new_pid" ]; then
            log_success "TX-Worker berhasil aktif (PID: $new_pid). Memonitor antrean RabbitMQ."
        else
            log_error "TX-Worker gagal menyala. Periksa log: tail -n 30 $BASE_DIR/tx-worker.log"
        fi
    fi
}

stop_tx_worker() {
    log_info "Menghentikan TX-Worker..."
    pkill -f "node tx-worker/src/index.js" || true
    rm -f "$PID_DIR/tx-worker.pid"
    log_success "TX-Worker dihentikan."
}

# ------------------------------------------------------------------------------
# STATUS DASHBOARD
# ------------------------------------------------------------------------------
show_status() {
    log_header "STATUS EKOSISTEM EZSIGN BACKEND"

    echo -e "${BOLD}1. INFRASTRUCTURE LAYER${NC}"
    # Postgres
    if docker ps --format '{{.Names}}' | grep -q "^qrypscan_db_container$"; then
        echo -e "   - PostgreSQL (TimescaleDB) : ${GREEN}[RUNNING]${NC} Container: qrypscan_db_container (Port: 5432)"
    else
        echo -e "   - PostgreSQL (TimescaleDB) : ${RED}[STOPPED]${NC}"
    fi

    # RabbitMQ
    if systemctl is-active --quiet rabbitmq-server; then
        echo -e "   - RabbitMQ Server          : ${GREEN}[RUNNING]${NC} Port: 5672 (Management: 15672)"
    else
        echo -e "   - RabbitMQ Server          : ${RED}[STOPPED]${NC}"
    fi

    # Redis
    if systemctl is-active --quiet redis-server; then
        echo -e "   - Redis Server             : ${GREEN}[RUNNING]${NC} Port: 6379"
    else
        echo -e "   - Redis Server             : ${RED}[STOPPED]${NC}"
    fi

    echo ""
    echo -e "${BOLD}2. BLOCKCHAIN & SECURITY LAYER${NC}"
    # Besu
    local besu_nodes=$(pgrep -f "besu.*--config-file" | wc -l || true)
    if [ "$besu_nodes" -ge 1 ]; then
        local block_hex=$(curl -s -X POST --data '{"jsonrpc":"2.0","method":"eth_blockNumber","params":[],"id":1}' -H "Content-Type: application/json" http://127.0.0.1:8545 2>/dev/null | jq -r '.result' || echo "null")
        local block_dec="unknown"
        if [ "$block_hex" != "null" ] && [ -n "$block_hex" ]; then
            block_dec=$((block_hex))
        fi
        echo -e "   - Hyperledger Besu Cluster : ${GREEN}[RUNNING]${NC} $besu_nodes/6 Nodes Aktif | RPC: 8545 | Latest Block: #${BOLD}$block_dec${NC}"
    else
        echo -e "   - Hyperledger Besu Cluster : ${RED}[STOPPED]${NC} (0 Node)"
    fi

    # Vault
    local vault_pid=$(pgrep -x vault | head -n 1 || true)
    if [ -n "$vault_pid" ] && curl -s "$VAULT_ADDR/v1/sys/health" >/dev/null 2>&1; then
        echo -e "   - HashiCorp Vault KMS      : ${GREEN}[RUNNING]${NC} PID: $vault_pid | Port: $VAULT_PORT | Storage: file (persistent)"
    else
        echo -e "   - HashiCorp Vault KMS      : ${RED}[STOPPED]${NC}"
    fi

    echo ""
    echo -e "${BOLD}3. APPLICATION LAYER${NC}"
    # Middleware
    local mw_pid=$(pgrep -f "node middleware/index.js" || true)
    if [ -n "$mw_pid" ]; then
        local health_res=$(curl -s http://127.0.0.1:3000/health 2>/dev/null | jq -r '.status' || echo "DOWN")
        echo -e "   - Fastify Middleware API   : ${GREEN}[RUNNING]${NC} PID: $mw_pid | Port: 3000 | Health: $health_res"
    else
        echo -e "   - Fastify Middleware API   : ${RED}[STOPPED]${NC}"
    fi

    # TX-Worker
    local worker_pid=$(pgrep -f "node tx-worker/src/index.js" || true)
    if [ -n "$worker_pid" ]; then
        echo -e "   - Web2/Web3 TX-Worker      : ${GREEN}[RUNNING]${NC} PID: $worker_pid | Queues: web2_pending_signature_queue, web3_ready_queue"
    else
        echo -e "   - Web2/Web3 TX-Worker      : ${RED}[STOPPED]${NC}"
    fi

    echo -e "${PURPLE}======================================================================${NC}"
}

# ------------------------------------------------------------------------------
# LOG VIEWER
# ------------------------------------------------------------------------------
tail_logs() {
    local target="$1"
    case "$target" in
        worker|tx-worker)
            tail -n 50 -f "$BASE_DIR/tx-worker.log"
            ;;
        middleware|api)
            tail -n 50 -f "$BASE_DIR/middleware.log"
            ;;
        vault|kms)
            tail -n 50 -f "$BASE_DIR/vault.log"
            ;;
        besu)
            local node_idx="${2:-5}"
            tail -n 50 -f "$BESU_DIR/node$node_idx/node$node_idx.log"
            ;;
        *)
            echo "Pilihan log yang tersedia: worker, middleware, vault, besu [0-5]"
            exit 1
            ;;
    esac
}

# ------------------------------------------------------------------------------
# ORKESTRASI UTAMA
# ------------------------------------------------------------------------------
case "$1" in
    start)
        log_header "MEMULAI SELURUH LAYANAN EKOSISTEM EZSIGN"
        start_db
        start_rabbitmq
        start_redis
        start_besu
        start_vault
        start_middleware
        start_tx_worker
        echo ""
        log_success "Seluruh layanan EzSign backend berhasil dijalankan secara terpadu!"
        echo ""
        show_status
        ;;
    stop)
        log_header "MENGHENTIKAN LAYANAN EZSIGN"
        stop_tx_worker
        stop_middleware
        stop_vault
        stop_besu
        if [ "$2" == "--all" ]; then
            stop_db
        else
            log_info "Database (Postgres), RabbitMQ, & Redis tetap berjalan. Gunakan 'stop --all' untuk mematikan semuanya."
        fi
        echo ""
        show_status
        ;;
    restart)
        log_header "MEMUAT ULANG EKOSISTEM EZSIGN"
        $0 stop
        sleep 2
        $0 start
        ;;
    status)
        show_status
        ;;
    logs)
        tail_logs "$2" "$3"
        ;;
    *)
        echo -e "${BOLD}Panduan Penggunaan ezsign-ctl:${NC}"
        echo "  $0 start        - Jalankan semua 7 layanan backend secara berurutan"
        echo "  $0 stop         - Hentikan TX-Worker, Middleware, Vault, & Besu"
        echo "  $0 stop --all   - Hentikan seluruh layanan termasuk Docker DB"
        echo "  $0 restart      - Muat ulang seluruh layanan"
        echo "  $0 status       - Cek dashboard status kesehatan & block height"
        echo "  $0 logs <svc>   - Pantau streaming log (worker | middleware | vault | besu)"
        exit 1
        ;;
esac
