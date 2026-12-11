'use strict';

const { createClient } = require('redis');

class MiddlewareRedisStore {
  constructor(options = {}) {
    this.url = options.url || process.env.REDIS_URL || 'redis://localhost:6379';
    this.client = options.client || null;
    this.isConnecting = false;
  }

  async connect() {
    if (this.client && this.client.isOpen) {
      return this.client;
    }
    if (this.isConnecting) {
      while (this.isConnecting) {
        await new Promise((r) => setTimeout(r, 20));
      }
      if (this.client && this.client.isOpen) return this.client;
    }

    this.isConnecting = true;
    try {
      if (!this.client) {
        this.client = createClient({ url: this.url });
        this.client.on('error', (err) => {
          console.error('[MiddlewareRedis] Error:', err.message);
        });
      }
      if (!this.client.isOpen) {
        await this.client.connect();
      }
      return this.client;
    } finally {
      this.isConnecting = false;
    }
  }

  async saveWeb3Challenge(challenge, ttlSeconds = 300) {
    const client = await this.connect();
    const ttl = Math.max(1, Number(ttlSeconds || 300));
    const serialized = JSON.stringify(challenge);
    await client.set(`ezsign:web3:challenge:nonce:${challenge.nonce}`, serialized, { EX: ttl });
    await client.set(`ezsign:web3:challenge:id:${challenge.challengeId}`, serialized, { EX: ttl });
    return challenge;
  }

  async getWeb3Challenge({ challengeId, nonce } = {}) {
    const client = await this.connect();
    let raw = null;
    if (nonce !== undefined && nonce !== null && String(nonce).trim() !== '') {
      raw = await client.get(`ezsign:web3:challenge:nonce:${String(nonce).trim()}`);
    }
    if (!raw && challengeId) {
      raw = await client.get(`ezsign:web3:challenge:id:${String(challengeId).trim()}`);
    }
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  async isNonceUsed(nonce) {
    if (nonce === undefined || nonce === null || String(nonce).trim() === '') return false;
    const client = await this.connect();
    const exists = await client.exists(`ezsign:web3:used_nonce:${String(nonce).trim()}`);
    return exists === 1;
  }

  async markNonceUsedAtomically(nonce, challengeId, ttlSeconds = 86400) {
    const client = await this.connect();
    const cleanNonce = String(nonce).trim();
    const ttl = Math.max(60, Number(ttlSeconds || 86400));
    const res = await client.set(`ezsign:web3:used_nonce:${cleanNonce}`, '1', {
      NX: true,
      EX: ttl
    });
    if (res !== 'OK') {
      return false;
    }
    // Hapus challenge aktif agar tidak dapat dipakai lagi
    await client.del(`ezsign:web3:challenge:nonce:${cleanNonce}`);
    if (challengeId) {
      await client.del(`ezsign:web3:challenge:id:${String(challengeId).trim()}`);
    }
    return true;
  }

  async markQrNonceUsedAtomically(nonce, ttlSeconds = 300) {
    const client = await this.connect();
    const cleanNonce = String(nonce).trim();
    const ttl = Math.max(60, Number(ttlSeconds || 300));
    const res = await client.set(`ezsign:qr:used_nonce:${cleanNonce}`, '1', {
      NX: true,
      EX: ttl
    });
    return res === 'OK';
  }

  async close() {
    try {
      if (this.client && this.client.isOpen) {
        await this.client.quit();
      }
    } catch {
      // Ignore close errors
    }
  }
}

const defaultRedisStore = new MiddlewareRedisStore();

module.exports = defaultRedisStore;
module.exports.MiddlewareRedisStore = MiddlewareRedisStore;
