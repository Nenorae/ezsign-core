#!/usr/bin/env bash
# ==============================================================================
# FASE 2 - 01: External Security Surface, WebPKI TLS, CORS & Port Closure Probe
# Portable Black-Box: Zero hardcoded localhost, strict WebPKI TLS (no -k),
# auto-discovers resolved public IPs from EXTERNAL_* URLs + EXTERNAL_PROBE_HOSTS.
# ==============================================================================
set -u

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

EXTERNAL_API_URL="${EXTERNAL_API_URL:-https://api.nenorae.my.id}"
EXTERNAL_GRAPHQL_URL="${EXTERNAL_GRAPHQL_URL:-https://indexer.nenorae.my.id/graphql}"
EXTERNAL_EXPLORER_URL="${EXTERNAL_EXPLORER_URL:-https://explorer.nenorae.my.id}"
EXTERNAL_RPC_URL="${EXTERNAL_RPC_URL:-https://besu.nenorae.my.id}"
EXTERNAL_WS_URL="${EXTERNAL_WS_URL:-}"
EXTERNAL_PROBE_HOSTS="${EXTERNAL_PROBE_HOSTS:-}"
EXT_RESULTS_DIR="${EXT_RESULTS_DIR:-results}"

EXTRA_ARGS=()
while [ $# -gt 0 ]; do
  EXTRA_ARGS+=("$1")
  shift
done

echo "=== [01] EXTERNAL SECURITY SURFACE, WEBPKI TLS, CORS & PORT PROBE ==="
echo "  API URL      : $EXTERNAL_API_URL"
echo "  GraphQL URL  : $EXTERNAL_GRAPHQL_URL"
echo "  Explorer URL : $EXTERNAL_EXPLORER_URL"
echo "  RPC URL      : $EXTERNAL_RPC_URL"
[ -n "$EXTERNAL_PROBE_HOSTS" ] && echo "  Probe Hosts  : $EXTERNAL_PROBE_HOSTS"

NODE_PATH="$SCRIPT_DIR/node_modules:$REPO_ROOT/node_modules${NODE_PATH:+:$NODE_PATH}" \
EXTERNAL_API_URL="$EXTERNAL_API_URL" \
EXTERNAL_GRAPHQL_URL="$EXTERNAL_GRAPHQL_URL" \
EXTERNAL_EXPLORER_URL="$EXTERNAL_EXPLORER_URL" \
EXTERNAL_RPC_URL="$EXTERNAL_RPC_URL" \
EXTERNAL_WS_URL="$EXTERNAL_WS_URL" \
EXTERNAL_PROBE_HOSTS="$EXTERNAL_PROBE_HOSTS" \
EXT_RESULTS_DIR="$EXT_RESULTS_DIR" \
node -e '
"use strict";
const dns = require("node:dns").promises;
const { URL } = require("node:url");
const WebSocket = require("ws");
const {
  CONFIG,
  TestReporter,
  validateExternalUrl,
  isLoopbackHost,
  httpRequest,
  inspectTlsCertificate,
  probeTcpPort
} = require(process.argv[1]);

async function checkTlsEndpoint(reporter, label, rawUrl, probeRequestFn) {
  const v = validateExternalUrl(rawUrl, ["https:"]);
  reporter.check(
    v.valid,
    `${label}: URL publik valid (HTTPS & non-loopback)`,
    v.valid ? rawUrl : `invalid/insecure target=${rawUrl}`
  );
  if (!v.valid) return [];

  let resolvedIps = [];
  let dnsError = null;
  try {
    const res = await dns.lookup(v.hostname, { all: true });
    resolvedIps = res.map((r) => r.address);
  } catch (err) {
    dnsError = err.code || err.message;
  }
  reporter.check(
    resolvedIps.length > 0,
    `${label}: Resolusi DNS publik (${v.hostname}) berhasil`,
    dnsError ? `DNS_FAIL=${dnsError}` : `ips=${resolvedIps.join(",")}`
  );

  const tlsInfo = await inspectTlsCertificate(v.hostname, Number(v.port || 443), 5000);
  reporter.check(
    tlsInfo.connected && tlsInfo.authorized,
    `${label}: Sertifikat WebPKI TLS valid (strict CA + SAN match)`,
    tlsInfo.authorized
      ? `issuer=${JSON.stringify(tlsInfo.issuer?.O || tlsInfo.issuer?.CN)}, proto=${tlsInfo.protocol}, validTo=${tlsInfo.validTo}`
      : `error=${tlsInfo.authorizationError || tlsInfo.error}`
  );

  const httpRes = await probeRequestFn(rawUrl);
  reporter.check(
    httpRes.ok,
    `${label}: Respons HTTPS live sehat`,
    httpRes.networkError
      ? `networkError=${httpRes.networkError}`
      : `status=${httpRes.status}, hsts=${httpRes.headers["strict-transport-security"] || "missing"}`
  );

  return resolvedIps.filter((ip) => !isLoopbackHost(ip));
}

async function checkWssUpgrade(wsUrl) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    let ws;
    try {
      ws = new WebSocket(wsUrl, { handshakeTimeout: 5000 });
    } catch (err) {
      resolve({ ok: false, error: err.message });
      return;
    }
    const timer = setTimeout(() => {
      try { ws.terminate(); } catch {}
      resolve({ ok: false, error: "WSS_TIMEOUT" });
    }, 5500);
    ws.on("open", () => {
      ws.send(JSON.stringify({ action: "ping" }));
    });
    ws.on("message", (buf) => {
      clearTimeout(timer);
      const txt = buf.toString("utf8");
      try { ws.close(); } catch {}
      resolve({ ok: txt.includes("pong"), durationMs: Math.round((performance.now() - t0) * 100) / 100, msg: txt });
    });
    ws.on("error", (err) => {
      clearTimeout(timer);
      resolve({ ok: false, error: err.message });
    });
  });
}

(async () => {
  const reporter = new TestReporter(
    "FASE_2_01_EXT_SECURITY_AND_PORT_PROBE",
    "01_ext_security_and_port_probe.json"
  );

  const discoveredIps = new Set();

  // 1. Audit TLS + DNS + Respons HTTPS seluruh 4 endpoint publik
  for (const ips of await Promise.all([
    checkTlsEndpoint(reporter, "API", CONFIG.apiUrl, (u) =>
      httpRequest(`${u}/health`, { timeoutMs: 5000 })
    ),
    checkTlsEndpoint(reporter, "GraphQL", CONFIG.graphqlUrl, (u) =>
      httpRequest(u, {
        method: "POST",
        body: { query: "{ __typename }" },
        timeoutMs: 5000
      })
    ),
    checkTlsEndpoint(reporter, "Explorer", CONFIG.explorerUrl, (u) =>
      httpRequest(`${u}/`, { timeoutMs: 5000 })
    ),
    checkTlsEndpoint(reporter, "Besu RPC", CONFIG.rpcUrl, (u) =>
      httpRequest(u, {
        method: "POST",
        body: { jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] },
        timeoutMs: 5000
      })
    )
  ])) {
    for (const ip of ips) discoveredIps.add(ip);
  }

  // 2. Cek WSS Handshake Endpoint
  const wsCheck = validateExternalUrl(CONFIG.wsUrl, ["wss:"]);
  reporter.check(
    wsCheck.valid,
    "WSS: URL publik valid (WSS & non-loopback)",
    wsCheck.valid ? CONFIG.wsUrl : `invalid/insecure target=${CONFIG.wsUrl}`
  );
  if (wsCheck.valid) {
    const wsRes = await checkWssUpgrade(CONFIG.wsUrl);
    reporter.check(wsRes.ok, "WSS: Upgrade & ping-pong handshake via TLS berhasil", JSON.stringify(wsRes));
  } else {
    reporter.check(false, "WSS: Upgrade & ping-pong handshake via TLS berhasil", "Target bukan wss:// publik");
  }

  // 3. Cek Header CORS pada API & GraphQL Publik (origin diambil dinamis dari EXTERNAL_EXPLORER_URL)
  let extOrigin = "https://explorer.nenorae.my.id";
  try {
    extOrigin = new URL(CONFIG.explorerUrl).origin;
  } catch {}

  const corsApi = await httpRequest(`${CONFIG.apiUrl}/api/v1/verify-identity`, {
    method: "OPTIONS",
    headers: {
      Origin: extOrigin,
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "Content-Type, Idempotency-Key, x-correlation-id"
    },
    timeoutMs: 5000
  });
  const acaoApi = corsApi.headers["access-control-allow-origin"] || "";
  const acahApi = (corsApi.headers["access-control-allow-headers"] || "").toLowerCase();
  reporter.check(
    !corsApi.networkError && (corsApi.status === 204 || corsApi.status === 200) &&
      (acaoApi === "*" || acaoApi === extOrigin) &&
      acahApi.includes("idempotency-key"),
    "CORS API Publik: Preflight OPTIONS mengizinkan Origin eksternal & header Idempotency-Key",
    corsApi.networkError
      ? `networkError=${corsApi.networkError}`
      : `status=${corsApi.status}, acao=${acaoApi}, acah=${acahApi}`
  );

  const corsGql = await httpRequest(CONFIG.graphqlUrl, {
    method: "OPTIONS",
    headers: {
      Origin: extOrigin,
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "Content-Type"
    },
    timeoutMs: 5000
  });
  const acaoGql = corsGql.headers["access-control-allow-origin"] || "";
  reporter.check(
    !corsGql.networkError && (corsGql.status === 204 || corsGql.status === 200) &&
      (acaoGql === "*" || acaoGql === extOrigin),
    "CORS GraphQL Publik: Preflight OPTIONS mengizinkan Origin eksternal",
    corsGql.networkError
      ? `networkError=${corsGql.networkError}`
      : `status=${corsGql.status}, acao=${acaoGql}`
  );

  // 4. Uji Negatif Probe TCP ke Port Internal (5432, 5672, 15672, 6379, 8200)
  // & Port Backend Mentah (3000, 4000, 3001, 8545) pada IP hasil DNS + EXTERNAL_PROBE_HOSTS
  for (const h of CONFIG.probeHosts) {
    if (!isLoopbackHost(h)) discoveredIps.add(h);
  }
  const probeTargets = [...discoveredIps];
  const internalPorts = [5432, 5672, 15672, 6379, 8200];
  const rawAppPorts = [3000, 4000, 3001, 8545];
  const probeSummary = {};

  if (probeTargets.length === 0) {
    reporter.check(
      false,
      "Port Closure Probe: Tersedia host/IP target non-loopback (dari DNS domain atau EXTERNAL_PROBE_HOSTS)",
      "DNS gagal resolve dan EXTERNAL_PROBE_HOSTS kosong"
    );
  } else {
    for (const host of probeTargets) {
      const internalResults = await Promise.all(internalPorts.map((p) => probeTcpPort(host, p, 2000)));
      const allInternalClosed = internalResults.every((r) => r.state !== "OPEN");
      reporter.check(
        allInternalClosed,
        `Port Closure Internal (${host}): Port 5432,5672,15672,6379,8200 wajib TIMEOUT/REFUSED`,
        internalResults.map((r) => `${r.port}:${r.state}`).join(", ")
      );

      const rawResults = await Promise.all(rawAppPorts.map((p) => probeTcpPort(host, p, 2000)));
      const allRawClosed = rawResults.every((r) => r.state !== "OPEN");
      reporter.check(
        allRawClosed,
        `Port Backend Langsung Tanpa TLS (${host}): Port 3000,4000,3001,8545 tertutup dari luar (hanya via 443)`,
        rawResults.map((r) => `${r.port}:${r.state}`).join(", ")
      );

      probeSummary[host] = { internal: internalResults, rawBackend: rawResults };
    }
  }

  reporter.setMetric("probeTargets", probeTargets);
  reporter.setMetric("portProbes", probeSummary);
  const summary = reporter.summarize();
  process.exit(summary.failed === 0 ? 0 : 1);
})().catch((err) => {
  console.error("[FATAL 01]", err);
  process.exit(1);
});
' "$SCRIPT_DIR/_common_ext.js" "${EXTRA_ARGS[@]}"
