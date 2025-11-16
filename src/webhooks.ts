// src/webhooks.ts - Webhook Infrastructure for Event-Driven Automation
import { Context } from 'hono';

// Webhook Types
export enum WebhookEvent {
  DOCUMENT_ADDED = 'document_added',
  DOCUMENT_DELETED = 'document_deleted',
  KB_SYNCED = 'kb_synced',
  SIZE_THRESHOLD_EXCEEDED = 'size_threshold_exceeded',
  OPTIMIZATION_COMPLETED = 'optimization_completed'
}

export interface WebhookRegistration {
  webhook_id: string;
  url: string;
  events: WebhookEvent[];
  secret: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface WebhookDelivery {
  delivery_id: string;
  webhook_id: string;
  event: WebhookEvent;
  status: 'pending' | 'success' | 'failed';
  attempts: number;
  response_code?: number;
  timestamp: string;
  payload: any;
  error_message?: string;
}

export interface WebhookPayload {
  event: WebhookEvent;
  project_id: string;
  data: any;
  timestamp: string;
}

// Database Schema
export const WEBHOOK_SCHEMA = `
  -- Webhooks table
  CREATE TABLE IF NOT EXISTS webhooks (
    webhook_id TEXT PRIMARY KEY,
    url TEXT NOT NULL,
    events TEXT NOT NULL,
    secret TEXT NOT NULL,
    active INTEGER DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );

  -- Webhook deliveries table
  CREATE TABLE IF NOT EXISTS webhook_deliveries (
    delivery_id TEXT PRIMARY KEY,
    webhook_id TEXT NOT NULL,
    event TEXT NOT NULL,
    status TEXT DEFAULT 'pending',
    attempts INTEGER DEFAULT 0,
    response_code INTEGER,
    timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    payload TEXT NOT NULL,
    error_message TEXT,
    FOREIGN KEY (webhook_id) REFERENCES webhooks(webhook_id) ON DELETE CASCADE
  );

  -- Create indices for better query performance
  CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_webhook_id ON webhook_deliveries(webhook_id);
  CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_event ON webhook_deliveries(event);
  CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_status ON webhook_deliveries(status);
  CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_timestamp ON webhook_deliveries(timestamp);
`;

// Webhook Service
export class WebhookService {
  constructor(private db: D1Database) {}

  // Generate unique IDs
  private generateId(prefix: string): string {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  // Generate signing secret
  private generateSecret(): string {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let secret = 'whs_';
    for (let i = 0; i < 32; i++) {
      secret += chars[Math.floor(Math.random() * chars.length)];
    }
    return secret;
  }

  // Sign payload with HMAC-SHA256
  async signPayload(payload: string, secret: string): Promise<string> {
    const encoder = new TextEncoder();
    const keyData = encoder.encode(secret);
    const messageData = encoder.encode(payload);

    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      keyData,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );

    const signature = await crypto.subtle.sign('HMAC', cryptoKey, messageData);
    const hashArray = Array.from(new Uint8Array(signature));
    const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    return `sha256=${hashHex}`;
  }

  // Verify webhook signature
  async verifySignature(payload: string, signature: string, secret: string): Promise<boolean> {
    const expectedSignature = await this.signPayload(payload, secret);
    return signature === expectedSignature;
  }

  // Register webhook
  async register(url: string, events: WebhookEvent[], secret?: string): Promise<WebhookRegistration> {
    const webhook_id = this.generateId('wh');
    const webhook_secret = secret || this.generateSecret();
    const eventsStr = events.join(',');

    await this.db
      .prepare('INSERT INTO webhooks (webhook_id, url, events, secret, active) VALUES (?, ?, ?, ?, 1)')
      .bind(webhook_id, url, eventsStr, webhook_secret)
      .run();

    const webhook: WebhookRegistration = {
      webhook_id,
      url,
      events,
      secret: webhook_secret,
      active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    return webhook;
  }

  // Get webhook by ID
  async getWebhook(webhook_id: string): Promise<WebhookRegistration | null> {
    const result = await this.db
      .prepare('SELECT * FROM webhooks WHERE webhook_id = ?')
      .bind(webhook_id)
      .first<any>();

    if (!result) return null;

    return {
      webhook_id: result.webhook_id,
      url: result.url,
      events: result.events.split(',') as WebhookEvent[],
      secret: result.secret,
      active: result.active === 1,
      created_at: result.created_at,
      updated_at: result.updated_at
    };
  }

  // List all webhooks
  async listWebhooks(active_only: boolean = false): Promise<WebhookRegistration[]> {
    const query = active_only
      ? 'SELECT * FROM webhooks WHERE active = 1 ORDER BY created_at DESC'
      : 'SELECT * FROM webhooks ORDER BY created_at DESC';

    const result = await this.db.prepare(query).all<any>();

    return (result.results || []).map(row => ({
      webhook_id: row.webhook_id,
      url: row.url,
      events: row.events.split(',') as WebhookEvent[],
      secret: row.secret,
      active: row.active === 1,
      created_at: row.created_at,
      updated_at: row.updated_at
    }));
  }

  // Delete webhook
  async deleteWebhook(webhook_id: string): Promise<boolean> {
    const result = await this.db
      .prepare('DELETE FROM webhooks WHERE webhook_id = ?')
      .bind(webhook_id)
      .run();

    return result.success && (result.meta?.changes || 0) > 0;
  }

  // Update webhook
  async updateWebhook(
    webhook_id: string,
    updates: { url?: string; events?: WebhookEvent[]; active?: boolean }
  ): Promise<boolean> {
    const webhook = await this.getWebhook(webhook_id);
    if (!webhook) return false;

    const url = updates.url || webhook.url;
    const events = updates.events || webhook.events;
    const active = updates.active !== undefined ? updates.active : webhook.active;

    const result = await this.db
      .prepare('UPDATE webhooks SET url = ?, events = ?, active = ?, updated_at = CURRENT_TIMESTAMP WHERE webhook_id = ?')
      .bind(url, events.join(','), active ? 1 : 0, webhook_id)
      .run();

    return result.success;
  }

  // Trigger webhook
  async triggerWebhooks(event: WebhookEvent, project_id: string, data: any): Promise<{
    event_id: string;
    webhooks_triggered: number;
    deliveries: Array<{ webhook_id: string; status: string; delivery_id: string }>;
  }> {
    // Get all active webhooks for this event
    const webhooks = await this.listWebhooks(true);
    const relevantWebhooks = webhooks.filter(wh => wh.events.includes(event));

    const event_id = this.generateId('evt');
    const deliveries: Array<{ webhook_id: string; status: string; delivery_id: string }> = [];

    // Create payload
    const payload: WebhookPayload = {
      event,
      project_id,
      data,
      timestamp: new Date().toISOString()
    };

    // Queue deliveries for each webhook
    for (const webhook of relevantWebhooks) {
      const delivery_id = this.generateId('del');
      const payloadStr = JSON.stringify(payload);

      // Store delivery record
      await this.db
        .prepare(
          'INSERT INTO webhook_deliveries (delivery_id, webhook_id, event, status, payload) VALUES (?, ?, ?, ?, ?)'
        )
        .bind(delivery_id, webhook.webhook_id, event, 'pending', payloadStr)
        .run();

      deliveries.push({
        webhook_id: webhook.webhook_id,
        status: 'pending',
        delivery_id
      });

      // Trigger webhook delivery (async, don't wait)
      this.deliverWebhook(webhook, delivery_id, payload, payloadStr).catch(err => {
        console.error('Webhook delivery error:', err);
      });
    }

    return {
      event_id,
      webhooks_triggered: relevantWebhooks.length,
      deliveries
    };
  }

  // Deliver webhook (internal method)
  private async deliverWebhook(
    webhook: WebhookRegistration,
    delivery_id: string,
    payload: WebhookPayload,
    payloadStr: string
  ): Promise<void> {
    try {
      // Sign payload
      const signature = await this.signPayload(payloadStr, webhook.secret);

      // Send webhook
      const response = await fetch(webhook.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Webhook-Signature': signature,
          'X-Webhook-Timestamp': payload.timestamp,
          'X-Webhook-Event': payload.event,
          'User-Agent': 'Claude-Webhook/1.0'
        },
        body: payloadStr,
        signal: AbortSignal.timeout(10000) // 10s timeout
      });

      // Update delivery record
      await this.db
        .prepare(
          'UPDATE webhook_deliveries SET status = ?, response_code = ?, attempts = attempts + 1 WHERE delivery_id = ?'
        )
        .bind(response.ok ? 'success' : 'failed', response.status, delivery_id)
        .run();
    } catch (error) {
      // Update delivery record with error
      await this.db
        .prepare(
          'UPDATE webhook_deliveries SET status = ?, error_message = ?, attempts = attempts + 1 WHERE delivery_id = ?'
        )
        .bind('failed', error instanceof Error ? error.message : 'Unknown error', delivery_id)
        .run();
    }
  }

  // Get delivery history
  async getDeliveries(options: {
    webhook_id?: string;
    event?: WebhookEvent;
    status?: 'pending' | 'success' | 'failed';
    limit?: number;
    offset?: number;
  }): Promise<{ total: number; deliveries: WebhookDelivery[] }> {
    const { webhook_id, event, status, limit = 50, offset = 0 } = options;

    // Build query
    let query = 'SELECT * FROM webhook_deliveries WHERE 1=1';
    const params: any[] = [];

    if (webhook_id) {
      query += ' AND webhook_id = ?';
      params.push(webhook_id);
    }
    if (event) {
      query += ' AND event = ?';
      params.push(event);
    }
    if (status) {
      query += ' AND status = ?';
      params.push(status);
    }

    // Count total
    const countQuery = query.replace('SELECT *', 'SELECT COUNT(*) as count');
    const countResult = await this.db.prepare(countQuery).bind(...params).first<{ count: number }>();
    const total = countResult?.count || 0;

    // Get deliveries
    query += ' ORDER BY timestamp DESC LIMIT ? OFFSET ?';
    params.push(limit, offset);

    const result = await this.db.prepare(query).bind(...params).all<any>();

    const deliveries: WebhookDelivery[] = (result.results || []).map(row => ({
      delivery_id: row.delivery_id,
      webhook_id: row.webhook_id,
      event: row.event as WebhookEvent,
      status: row.status,
      attempts: row.attempts,
      response_code: row.response_code,
      timestamp: row.timestamp,
      payload: JSON.parse(row.payload),
      error_message: row.error_message
    }));

    return { total, deliveries };
  }

  // Retry failed delivery
  async retryDelivery(delivery_id: string): Promise<boolean> {
    const delivery = await this.db
      .prepare('SELECT * FROM webhook_deliveries WHERE delivery_id = ?')
      .bind(delivery_id)
      .first<any>();

    if (!delivery) return false;

    const webhook = await this.getWebhook(delivery.webhook_id);
    if (!webhook) return false;

    const payload = JSON.parse(delivery.payload);
    await this.deliverWebhook(webhook, delivery_id, payload, delivery.payload);

    return true;
  }
}
