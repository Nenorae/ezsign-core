const amqp = require('amqplib');
const config = require('../config');

class RabbitMQService {
  constructor() {
    this.url = config.rabbitmq.url;
    // K-01: Nama antrean diambil dari konfigurasi terpusat (RABBITMQ_TX_QUEUE)
    // agar selaras dengan antrean yang dipublikasikan Middleware.
    this.queueName = config.rabbitmq.queueName;
    this.connection = null;
    this.channel = null;
    this.consumers = new Map(); // queueName -> consumerTag
  }

  async connect() {
    if (!this.connection) {
      this.connection = await amqp.connect(this.url);
      this.channel = await this.connection.createChannel();
      
      // Langkah 1: strict FIFO
      // Prefetch = 1 memastikan pesan didengarkan secara berurutan dan satu-satu per konsumen
      await this.channel.prefetch(1);
      await this.channel.assertExchange('ezsign.dlx', 'direct', { durable: true });
      await this.channel.assertQueue('web2_pending_signature_queue_dlq', { durable: true });
      await this.channel.assertQueue('web3_ready_queue_dlq', { durable: true });
      await this.channel.bindQueue('web2_pending_signature_queue_dlq', 'ezsign.dlx', 'web2_pending_signature_queue');
      await this.channel.bindQueue('web3_ready_queue_dlq', 'ezsign.dlx', 'web3_ready_queue');
      if (this.queueName) {
        await this.channel.assertQueue(this.queueName, { durable: true });
      }
    }
    return this.channel;
  }

  /**
   * Langkah 1: Consume
   * Mendengarkan pesan log secara pasif dan berurutan dari antrean RabbitMQ
   * 
   * @param {Function} onMessage - Callback(msg, content)
   * @param {string} [targetQueue] - Nama antrean yang ingin dikonsumsi (default: config queueName)
   */
  async consume(onMessage, targetQueue = this.queueName) {
    await this.connect();
    const qName = (targetQueue || this.queueName).trim();
    await this.channel.assertQueue(qName, { durable: true });

    const consumerResult = await this.channel.consume(qName, async (msg) => {
      if (msg !== null) {
        try {
          const content = JSON.parse(msg.content.toString());
          await onMessage(msg, content);
        } catch (error) {
          console.error(`[RabbitMQ] Error parsing message from queue '${qName}':`, error.message);
          // Jika payload cacat dari awal, nack agar tidak block pipeline
          this.nack(msg, false);
        }
      }
    }, { noAck: false }); // Membutuhkan explicit ACK sesuai Langkah 7

    this.consumers.set(qName, consumerResult.consumerTag);
    return consumerResult;
  }

  /**
   * M4.1: Mendengarkan beberapa antrean secara paralel.
   * Setiap antrean diperlakukan dengan Strict FIFO (prefetch=1).
   *
   * @param {string[]|string} queueNames - Daftar nama antrean
   * @param {Function} handler          - Callback (msg, content) => Promise
   * @returns {Promise<Array<{queue: string, consumerTag: string}>>}
   */
  async consumeMultiple(queueNames, handler) {
    await this.connect();
    const queues = Array.isArray(queueNames)
      ? queueNames
      : String(queueNames || '').split(',').map((q) => q.trim()).filter(Boolean);

    const activeConsumers = [];
    for (const q of queues) {
      const qName = q.trim();
      const consumer = await this.consume(handler, qName);
      console.log(`[RabbitMQ] Consuming queue: ${qName} (consumerTag: ${consumer.consumerTag})`);
      activeConsumers.push({ queue: qName, consumerTag: consumer.consumerTag });
    }
    return activeConsumers;
  }

  /**
   * Memeriksa status antrean (messageCount, consumerCount)
   * @param {string} queueName
   */
  async checkQueue(queueName) {
    await this.connect();
    return await this.channel.checkQueue(queueName);
  }

  /**
   * Langkah 7: ACK pesan di RabbitMQ (Sukses atau Timeout)
   */
  ack(msg) {
    if (this.channel) {
      this.channel.ack(msg);
    }
  }

  /**
   * Digunakan untuk mengirim pesan kembali atau ke Dead Letter Queue (DLQ)
   */
  nack(msg, requeue = false) {
    if (this.channel) {
      this.channel.nack(msg, false, requeue);
    }
  }

  /**
   * Menutup koneksi dan channel secara bersih
   */
  async disconnect() {
    try {
      if (this.channel) {
        await this.channel.close();
        this.channel = null;
      }
      if (this.connection) {
        await this.connection.close();
        this.connection = null;
      }
      this.consumers.clear();
    } catch (_) {
      // Abaikan error saat teardown
    }
  }
}

module.exports = new RabbitMQService();

