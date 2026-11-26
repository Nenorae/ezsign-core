'use strict';

const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const pino = require('pino');
const { ConfigurationError } = require('./errors');

// Cari file .env menggunakan path absolut stabil berbasis letak file ini, bukan cwd
const envCandidates = [
  process.env.DOTENV_CONFIG_PATH,
  path.resolve(__dirname, '../../../.env'),
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), '../.env')
].filter(Boolean);

for (const envPath of envCandidates) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath, quiet: true });
    break;
  }
}

const RABBITMQ_URL = process.env.RABBITMQ_URL;
const SECRET_KEY = process.env.SECRET_KEY || process.env.SALT_SECRET;
const DATABASE_URL = process.env.DATABASE_URL;

if (!RABBITMQ_URL) {
  throw new ConfigurationError('Variabel lingkungan RABBITMQ_URL wajib dikonfigurasi di file .env.');
}

if (!SECRET_KEY) {
  throw new ConfigurationError('Variabel lingkungan SECRET_KEY atau SALT_SECRET wajib dikonfigurasi di file .env.');
}

if (!DATABASE_URL && (!process.env.DB_USER || !process.env.DB_PASSWORD || !process.env.DB_NAME)) {
  throw new ConfigurationError(
    'Variabel basis data belum dikonfigurasi di file .env. Pastikan DATABASE_URL atau set (DB_USER, DB_PASSWORD, DB_NAME) terdefinisi.'
  );
}

const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: {
    paths: ['req.headers.authorization', 'password', 'secret', '*.secret', 'uuid'],
    censor: '[TERLINDUNGI]'
  }
});

const config = {
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || '0.0.0.0',
  rabbitmqUrl: RABBITMQ_URL,
  secretKey: SECRET_KEY,
  // K-01: Antrean TX-Worker ditentukan oleh satu variabel bersama
  // `RABBITMQ_TX_QUEUE` agar produsen (Middleware) dan konsumen (TX-Worker) selaras.
  txQueue: process.env.RABBITMQ_TX_QUEUE || process.env.RABBITMQ_WEB2_QUEUE || 'web2_pending_signature_queue',
  web2Queue: process.env.RABBITMQ_WEB2_QUEUE || 'web2_pending_signature_queue',
  web3Queue: process.env.RABBITMQ_WEB3_QUEUE || 'web3_ready_queue',
  ezsignApiUrl: process.env.EZSIGN_API_URL || 'http://localhost:8000/api/v1',
  ezsignApiTimeout: Math.min(Math.max(Number(process.env.EZSIGN_API_TIMEOUT || 150), 100), 200),
  db: {
    connectionString: DATABASE_URL || '',
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME
  }
};

module.exports = {
  config,
  logger
};
