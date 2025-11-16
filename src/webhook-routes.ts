// src/webhook-routes.ts - Webhook Management Routes
import { Context } from 'hono';
import { WebhookService, WebhookEvent } from './webhooks';

// Type guard for webhook events
function isValidWebhookEvent(event: string): event is WebhookEvent {
  return Object.values(WebhookEvent).includes(event as WebhookEvent);
}

export function registerWebhookRoutes(app: any) {
  // ============================================================================
  // WEBHOOK MANAGEMENT ROUTES
  // ============================================================================

  // Initialize webhook schema
  app.post('/webhooks/init', async (c: Context) => {
    if (c.env.DATABASE_ENABLE !== 'true' || !c.env.DB) {
      return c.json({ error: 'Database not enabled' }, 400);
    }

    const webhookService = new WebhookService(c.env.DB);

    try {
      // Import schema
      const { WEBHOOK_SCHEMA } = await import('./webhooks');

      // Execute schema
      await c.env.DB.exec(WEBHOOK_SCHEMA);

      return c.json({
        success: true,
        message: 'Webhook schema initialized successfully'
      });
    } catch (error) {
      return c.json({
        error: 'Failed to initialize webhook schema',
        message: error instanceof Error ? error.message : 'Unknown error'
      }, 500);
    }
  });

  // POST /webhooks/register - Register a webhook
  app.post('/webhooks/register', async (c: Context) => {
    if (c.env.DATABASE_ENABLE !== 'true' || !c.env.DB) {
      return c.json({ error: 'Database not enabled' }, 400);
    }

    try {
      const body = await c.req.json();
      const { url, events, secret, active = true } = body;

      // Validate input
      if (!url || !events || !Array.isArray(events)) {
        return c.json({
          error: 'Invalid request',
          message: 'url and events array are required'
        }, 400);
      }

      // Validate events
      const validEvents = events.filter(e => isValidWebhookEvent(e));
      if (validEvents.length === 0) {
        return c.json({
          error: 'Invalid events',
          message: 'At least one valid event type required',
          valid_events: Object.values(WebhookEvent)
        }, 400);
      }

      // Validate URL
      try {
        new URL(url);
      } catch {
        return c.json({ error: 'Invalid URL format' }, 400);
      }

      const webhookService = new WebhookService(c.env.DB);
      const webhook = await webhookService.register(url, validEvents, secret);

      return c.json({
        webhook_id: webhook.webhook_id,
        url: webhook.url,
        events: webhook.events,
        created_at: webhook.created_at,
        test_token: `test_${webhook.webhook_id}`,
        message: 'Webhook registered successfully'
      });
    } catch (error) {
      return c.json({
        error: 'Failed to register webhook',
        message: error instanceof Error ? error.message : 'Unknown error'
      }, 500);
    }
  });

  // GET /webhooks - List all webhooks
  app.get('/webhooks', async (c: Context) => {
    if (c.env.DATABASE_ENABLE !== 'true' || !c.env.DB) {
      return c.json({ error: 'Database not enabled' }, 400);
    }

    try {
      const active_only = c.req.query('active_only') === 'true';
      const webhookService = new WebhookService(c.env.DB);
      const webhooks = await webhookService.listWebhooks(active_only);

      return c.json({
        total: webhooks.length,
        webhooks: webhooks.map(wh => ({
          webhook_id: wh.webhook_id,
          url: wh.url,
          events: wh.events,
          active: wh.active,
          created_at: wh.created_at,
          updated_at: wh.updated_at
        }))
      });
    } catch (error) {
      return c.json({
        error: 'Failed to list webhooks',
        message: error instanceof Error ? error.message : 'Unknown error'
      }, 500);
    }
  });

  // GET /webhooks/:webhook_id - Get webhook by ID
  app.get('/webhooks/:webhook_id', async (c: Context) => {
    if (c.env.DATABASE_ENABLE !== 'true' || !c.env.DB) {
      return c.json({ error: 'Database not enabled' }, 400);
    }

    try {
      const webhook_id = c.req.param('webhook_id');
      const webhookService = new WebhookService(c.env.DB);
      const webhook = await webhookService.getWebhook(webhook_id);

      if (!webhook) {
        return c.json({ error: 'Webhook not found' }, 404);
      }

      return c.json({
        webhook_id: webhook.webhook_id,
        url: webhook.url,
        events: webhook.events,
        active: webhook.active,
        created_at: webhook.created_at,
        updated_at: webhook.updated_at
      });
    } catch (error) {
      return c.json({
        error: 'Failed to get webhook',
        message: error instanceof Error ? error.message : 'Unknown error'
      }, 500);
    }
  });

  // PUT /webhooks/:webhook_id - Update webhook
  app.put('/webhooks/:webhook_id', async (c: Context) => {
    if (c.env.DATABASE_ENABLE !== 'true' || !c.env.DB) {
      return c.json({ error: 'Database not enabled' }, 400);
    }

    try {
      const webhook_id = c.req.param('webhook_id');
      const body = await c.req.json();
      const { url, events, active } = body;

      const updates: any = {};
      if (url) updates.url = url;
      if (events) updates.events = events.filter(e => isValidWebhookEvent(e));
      if (active !== undefined) updates.active = active;

      const webhookService = new WebhookService(c.env.DB);
      const success = await webhookService.updateWebhook(webhook_id, updates);

      if (!success) {
        return c.json({ error: 'Webhook not found or update failed' }, 404);
      }

      return c.json({
        success: true,
        webhook_id,
        message: 'Webhook updated successfully'
      });
    } catch (error) {
      return c.json({
        error: 'Failed to update webhook',
        message: error instanceof Error ? error.message : 'Unknown error'
      }, 500);
    }
  });

  // DELETE /webhooks/:webhook_id - Delete webhook
  app.delete('/webhooks/:webhook_id', async (c: Context) => {
    if (c.env.DATABASE_ENABLE !== 'true' || !c.env.DB) {
      return c.json({ error: 'Database not enabled' }, 400);
    }

    try {
      const webhook_id = c.req.param('webhook_id');
      const webhookService = new WebhookService(c.env.DB);
      const success = await webhookService.deleteWebhook(webhook_id);

      if (!success) {
        return c.json({ error: 'Webhook not found' }, 404);
      }

      return c.json({
        success: true,
        webhook_id,
        message: 'Webhook deleted successfully'
      });
    } catch (error) {
      return c.json({
        error: 'Failed to delete webhook',
        message: error instanceof Error ? error.message : 'Unknown error'
      }, 500);
    }
  });

  // POST /webhooks/trigger - Trigger webhooks with event
  app.post('/webhooks/trigger', async (c: Context) => {
    if (c.env.DATABASE_ENABLE !== 'true' || !c.env.DB) {
      return c.json({ error: 'Database not enabled' }, 400);
    }

    try {
      const body = await c.req.json();
      const { event, project_id, data } = body;

      // Validate input
      if (!event || !project_id) {
        return c.json({
          error: 'Invalid request',
          message: 'event and project_id are required'
        }, 400);
      }

      if (!isValidWebhookEvent(event)) {
        return c.json({
          error: 'Invalid event type',
          valid_events: Object.values(WebhookEvent)
        }, 400);
      }

      const webhookService = new WebhookService(c.env.DB);
      const result = await webhookService.triggerWebhooks(event, project_id, data || {});

      return c.json({
        event_id: result.event_id,
        event,
        project_id,
        webhooks_triggered: result.webhooks_triggered,
        deliveries: result.deliveries,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      return c.json({
        error: 'Failed to trigger webhooks',
        message: error instanceof Error ? error.message : 'Unknown error'
      }, 500);
    }
  });

  // GET /webhooks/deliveries - Get webhook delivery history
  app.get('/webhooks/deliveries', async (c: Context) => {
    if (c.env.DATABASE_ENABLE !== 'true' || !c.env.DB) {
      return c.json({ error: 'Database not enabled' }, 400);
    }

    try {
      const webhook_id = c.req.query('webhook_id');
      const event = c.req.query('event');
      const status = c.req.query('status') as 'pending' | 'success' | 'failed' | undefined;
      const limit = parseInt(c.req.query('limit') || '50');
      const offset = parseInt(c.req.query('offset') || '0');

      const webhookService = new WebhookService(c.env.DB);
      const result = await webhookService.getDeliveries({
        webhook_id,
        event: event && isValidWebhookEvent(event) ? event as WebhookEvent : undefined,
        status,
        limit,
        offset
      });

      return c.json({
        total: result.total,
        limit,
        offset,
        deliveries: result.deliveries.map(d => ({
          delivery_id: d.delivery_id,
          webhook_id: d.webhook_id,
          event: d.event,
          status: d.status,
          attempts: d.attempts,
          response_code: d.response_code,
          timestamp: d.timestamp,
          error_message: d.error_message
        }))
      });
    } catch (error) {
      return c.json({
        error: 'Failed to get deliveries',
        message: error instanceof Error ? error.message : 'Unknown error'
      }, 500);
    }
  });

  // POST /webhooks/deliveries/:delivery_id/retry - Retry failed delivery
  app.post('/webhooks/deliveries/:delivery_id/retry', async (c: Context) => {
    if (c.env.DATABASE_ENABLE !== 'true' || !c.env.DB) {
      return c.json({ error: 'Database not enabled' }, 400);
    }

    try {
      const delivery_id = c.req.param('delivery_id');
      const webhookService = new WebhookService(c.env.DB);
      const success = await webhookService.retryDelivery(delivery_id);

      if (!success) {
        return c.json({ error: 'Delivery not found' }, 404);
      }

      return c.json({
        success: true,
        delivery_id,
        message: 'Delivery retry initiated'
      });
    } catch (error) {
      return c.json({
        error: 'Failed to retry delivery',
        message: error instanceof Error ? error.message : 'Unknown error'
      }, 500);
    }
  });

  // POST /webhooks/test - Test webhook delivery
  app.post('/webhooks/test', async (c: Context) => {
    if (c.env.DATABASE_ENABLE !== 'true' || !c.env.DB) {
      return c.json({ error: 'Database not enabled' }, 400);
    }

    try {
      const body = await c.req.json();
      const { webhook_id } = body;

      if (!webhook_id) {
        return c.json({ error: 'webhook_id required' }, 400);
      }

      const webhookService = new WebhookService(c.env.DB);
      const webhook = await webhookService.getWebhook(webhook_id);

      if (!webhook) {
        return c.json({ error: 'Webhook not found' }, 404);
      }

      // Trigger test event
      const result = await webhookService.triggerWebhooks(
        WebhookEvent.KB_SYNCED,
        'test_project_id',
        { test: true, message: 'This is a test webhook delivery' }
      );

      return c.json({
        success: true,
        webhook_id,
        test_delivery: result.deliveries[0],
        message: 'Test webhook sent'
      });
    } catch (error) {
      return c.json({
        error: 'Failed to test webhook',
        message: error instanceof Error ? error.message : 'Unknown error'
      }, 500);
    }
  });
}
