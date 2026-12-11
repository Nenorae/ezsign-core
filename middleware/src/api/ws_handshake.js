'use strict';

const { WebSocketServer, WebSocket } = require('ws');
const { URL } = require('url');

class HandshakeWebSocketHub {
  constructor() {
    this.wss = new WebSocketServer({ noServer: true });
    this.walletClients = new Map(); // walletLower -> Set<WebSocket>
    this.sessionClients = new Map(); // sessionId -> Set<WebSocket>
    this._attachedServer = null;
  }

  attach(httpServer) {
    if (!httpServer || this._attachedServer === httpServer) return;
    this._attachedServer = httpServer;

    httpServer.on('upgrade', (request, socket, head) => {
      let pathname = '';
      let parsedUrl = null;
      try {
        parsedUrl = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
        pathname = parsedUrl.pathname;
      } catch {
        socket.destroy();
        return;
      }

      if (pathname === '/api/v1/ws/handshake' || pathname === '/ws/handshake') {
        this.wss.handleUpgrade(request, socket, head, (ws) => {
          this.wss.emit('connection', ws, request, parsedUrl);
        });
      }
    });

    this.wss.on('connection', (ws, request, parsedUrl) => {
      const urlObj =
        parsedUrl || new URL(request.url, `http://${request.headers.host || 'localhost'}`);
      const initialWallet = (urlObj.searchParams.get('wallet') || '').trim().toLowerCase();
      const initialSession = (urlObj.searchParams.get('sessionId') || '').trim();

      ws._wallets = new Set();
      ws._sessions = new Set();

      if (initialWallet) this._registerWallet(ws, initialWallet);
      if (initialSession) this._registerSession(ws, initialSession);

      ws.on('message', (raw) => {
        try {
          const text = typeof raw === 'string' ? raw : raw.toString('utf8');
          const msg = JSON.parse(text);
          if (!msg || typeof msg !== 'object') return;

          const action = msg.action || msg.type;
          if (action === 'ping') {
            this._safeSend(ws, {
              action: 'pong',
              type: 'heartbeat_ack',
              timestamp: Math.floor(Date.now() / 1000)
            });
            return;
          }

          if (action === 'subscribe') {
            if (msg.wallet) {
              this._registerWallet(ws, String(msg.wallet).trim().toLowerCase());
            }
            if (msg.sessionId) {
              this._registerSession(ws, String(msg.sessionId).trim());
            }
            this._safeSend(ws, {
              action: 'subscribed',
              wallet: msg.wallet ? String(msg.wallet).trim().toLowerCase() : null,
              sessionId: msg.sessionId ? String(msg.sessionId).trim() : null,
              timestamp: Math.floor(Date.now() / 1000)
            });
          }
        } catch {
          // Ignore malformed WS client frame
        }
      });

      ws.on('close', () => {
        for (const w of ws._wallets) {
          const set = this.walletClients.get(w);
          if (set) {
            set.delete(ws);
            if (set.size === 0) this.walletClients.delete(w);
          }
        }
        for (const s of ws._sessions) {
          const set = this.sessionClients.get(s);
          if (set) {
            set.delete(ws);
            if (set.size === 0) this.sessionClients.delete(s);
          }
        }
      });
    });
  }

  _registerWallet(ws, walletLower) {
    if (!walletLower) return;
    ws._wallets.add(walletLower);
    if (!this.walletClients.has(walletLower)) {
      this.walletClients.set(walletLower, new Set());
    }
    this.walletClients.get(walletLower).add(ws);
  }

  _registerSession(ws, sessionId) {
    if (!sessionId) return;
    ws._sessions.add(sessionId);
    if (!this.sessionClients.has(sessionId)) {
      this.sessionClients.set(sessionId, new Set());
    }
    this.sessionClients.get(sessionId).add(ws);
  }

  _safeSend(ws, obj) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(obj));
    }
  }

  broadcastConsentRequest(targetWallet, requestData) {
    const w = String(targetWallet || '').trim().toLowerCase();
    const payload = {
      action: 'consent_request',
      type: 'consent_request',
      ...requestData
    };
    let delivered = 0;
    const set = this.walletClients.get(w);
    if (set) {
      for (const ws of set) {
        this._safeSend(ws, payload);
        delivered++;
      }
    }
    return delivered;
  }

  broadcastSessionStatus(sessionId, targetWallet, statusData) {
    const status = String(statusData.status || '').toUpperCase();
    const action =
      status === 'APPROVED'
        ? 'consent_approved'
        : status === 'REJECTED'
        ? 'consent_rejected'
        : 'consent_status';
    const payload = {
      action,
      type: action,
      sessionId,
      requestId: sessionId,
      ...statusData
    };

    const deliveredSet = new Set();
    if (sessionId && this.sessionClients.has(sessionId)) {
      for (const ws of this.sessionClients.get(sessionId)) {
        deliveredSet.add(ws);
      }
    }
    const w = String(targetWallet || '').trim().toLowerCase();
    if (w && this.walletClients.has(w)) {
      for (const ws of this.walletClients.get(w)) {
        deliveredSet.add(ws);
      }
    }

    for (const ws of deliveredSet) {
      this._safeSend(ws, payload);
    }
    return deliveredSet.size;
  }

  async close() {
    for (const client of this.wss.clients) {
      try {
        client.close();
      } catch {}
    }
    await new Promise((resolve) => this.wss.close(() => resolve()));
  }
}

module.exports = { HandshakeWebSocketHub };
