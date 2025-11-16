# Webhook Integration Instructions

This guide explains how to integrate the webhook infrastructure into the claude-project-proxy worker.

## Files Created

1. **src/webhooks.ts** - Webhook service and database schema
2. **src/webhook-routes.ts** - Webhook API endpoints

## Integration Steps

### Step 1: Import Webhook Routes

Add to `src/index.ts`:

```typescript
// Near the top with other imports
import { registerWebhookRoutes } from './webhook-routes';

// After creating the app instance and before export default app
// Around line 5030 (before export default app)
registerWebhookRoutes(app);

export default app;
```

### Step 2: Deploy Worker

```bash
cd /Users/jwin/cloudflare-setup/cloudflare-workers/workers/claude-project-proxy

# Deploy to Cloudflare
npm run deploy
```

### Step 3: Initialize Database Schema

```bash
# Using curl
curl -X POST https://your-worker.workers.dev/webhooks/init \
  -H "Content-Type: application/json"

# Expected response:
# {"success": true, "message": "Webhook schema initialized successfully"}
```

### Step 4: Verify Installation

```bash
# Test webhook registration
curl -X POST https://your-worker.workers.dev/webhooks/register \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://example.com/webhook",
    "events": ["document_added", "kb_synced"],
    "secret": "test_secret"
  }'

# Expected response:
# {
#   "webhook_id": "wh_...",
#   "url": "https://example.com/webhook",
#   "events": ["document_added", "kb_synced"],
#   "created_at": "2025-11-13T...",
#   "test_token": "test_wh_..."
# }
```

## Available Endpoints

After integration, these endpoints will be available:

- `POST /webhooks/init` - Initialize database schema
- `POST /webhooks/register` - Register webhook
- `GET /webhooks` - List webhooks
- `GET /webhooks/:webhook_id` - Get webhook details
- `PUT /webhooks/:webhook_id` - Update webhook
- `DELETE /webhooks/:webhook_id` - Delete webhook
- `POST /webhooks/trigger` - Trigger webhooks
- `GET /webhooks/deliveries` - Get delivery history
- `POST /webhooks/deliveries/:delivery_id/retry` - Retry failed delivery
- `POST /webhooks/test` - Test webhook

## Environment Requirements

Ensure these are set in `wrangler.jsonc` or Cloudflare dashboard:

```jsonc
{
  "vars": {
    "DATABASE_ENABLE": "true"
  },
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "claude-project-db",
      "database_id": "your-d1-database-id"
    }
  ]
}
```

## Testing

### Test 1: Health Check

```bash
curl https://your-worker.workers.dev/health
```

### Test 2: Initialize Schema

```bash
curl -X POST https://your-worker.workers.dev/webhooks/init
```

### Test 3: Register Webhook

```bash
curl -X POST https://your-worker.workers.dev/webhooks/register \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://webhook.site/unique-id",
    "events": ["document_added"],
    "secret": "test_secret"
  }'
```

### Test 4: Trigger Test Event

```bash
curl -X POST https://your-worker.workers.dev/webhooks/trigger \
  -H "Content-Type: application/json" \
  -d '{
    "event": "document_added",
    "project_id": "test_project",
    "data": {
      "document_id": "test_doc",
      "file_name": "test.txt"
    }
  }'
```

## Troubleshooting

### Issue: "Database not enabled"

**Solution**: Set `DATABASE_ENABLE=true` in environment variables

```bash
npx wrangler secret put DATABASE_ENABLE
# Enter: true
```

### Issue: "Table already exists"

**Solution**: Schema already initialized. Safe to ignore or use `DROP TABLE IF EXISTS` to reset.

### Issue: Route not found

**Solution**: Ensure `registerWebhookRoutes(app)` is called before `export default app`

## Code Location

The webhook integration code is located at:

- Worker webhook service: `/Users/jwin/cloudflare-setup/cloudflare-workers/workers/claude-project-proxy/src/webhooks.ts`
- Worker webhook routes: `/Users/jwin/cloudflare-setup/cloudflare-workers/workers/claude-project-proxy/src/webhook-routes.ts`
- Python SDK: `/Users/jwin/cloudflare-setup/claude-ai-automation-system/src/claude_api/webhooks.py`
- Automation: `/Users/jwin/cloudflare-setup/claude-ai-automation-system/automation/webhook_automation.py`

## Documentation

Complete documentation available at:

- **User Guide**: `/Users/jwin/cloudflare-setup/claude-ai-automation-system/docs/WEBHOOKS.md`
- **Deployment Guide**: `/Users/jwin/cloudflare-setup/claude-ai-automation-system/docs/WEBHOOK_DEPLOYMENT.md`
- **Tests**: `/Users/jwin/cloudflare-setup/claude-ai-automation-system/tests/test_webhooks.py`
- **Examples**: `/Users/jwin/cloudflare-setup/claude-ai-automation-system/examples/`

## Next Steps

1. ✅ Integrate webhook routes into worker
2. ✅ Deploy worker to Cloudflare
3. ✅ Initialize database schema
4. ✅ Test webhook registration
5. ✅ Set up Python webhook receiver
6. ✅ Monitor delivery success rate

---

**Version**: 1.0.0
**Last Updated**: 2025-11-13
**Author**: Claude Code
