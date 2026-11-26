# File: /home/ganen/ezsign-core/vault-config.hcl
# Persistent Production-like Vault Configuration (Non-Dev Mode)

storage "file" {
  path = "/home/ganen/ezsign-core/vault-data"
}

listener "tcp" {
  address     = "127.0.0.1:8200"
  tls_disable = 1
}

plugin_directory    = "/home/ganen/vault-plugins"
api_addr            = "http://127.0.0.1:8200"
disable_mlock       = true
ui                  = false
raw_storage_endpoint = true
