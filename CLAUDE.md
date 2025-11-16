# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is a **Cloudflare Worker** that acts as a proxy for the Claude API. It provides authenticated access to Claude projects, conversations, and other API endpoints through Cloudflare's Workers platform, featuring rate limiting, caching, IP whitelisting, and network orchestration capabilities.

**Tech Stack:**
- **Framework**: Hono.js (lightweight web framework)
- **Runtime**: Cloudflare Workers (serverless)
- **Language**: TypeScript
- **Testing**: Vitest with Cloudflare pool
- **Build**: Wrangler (Cloudflare's CLI tool)

## Quick Start Commands

```bash
# Install dependencies
npm install

# Development (local worker)
npm run dev
# or
npm start

# Test
npm test

# Deploy to Cloudflare
npm run deploy
# or use the provided script
./deploy.sh

# Generate TypeScript types for Worker environment
npm run cf-typegen
```

## Architecture Overview

### Core Components

The entire application lives in `src/index.ts` (a single large file). The architecture follows this pattern:

1. **Environment Interface** (`Env` interface): Defines all configuration (API tokens, auth credentials, KV namespaces, feature flags)
2. **Utility Classes**:
   - `ProxyLogger`: Structured JSON logging for all operations
   - `RateLimiter`: Token-bucket rate limiting using KV storage
   - `PerformanceMonitor`: Operation timing and error tracking
   - `IPWhitelist`: IP/CIDR-based access control
   - `CacheManager`: GET request caching with endpoint-specific TTLs

3. **Middleware Stack**:
   - Logging middleware (incoming/outgoing requests)
   - IP whitelist middleware (blocks unauthorized IPs early)
   - CORS middleware (configurable origins)
   - API key authentication (optional, for `/api/*` routes)
   - Rate limiting (optional, for `/api/*` routes)

4. **Route Handlers**:
   - **System Routes**: `/health`, `/analytics`, `/endpoints` - diagnostics and discovery
   - **Proxy Routes**: `/api/*` - forwards requests to Claude.ai API with authentication
   - **Bulk Operations**: `/bulk` - batch API requests with concurrency control
   - **Network Orchestration**: `/network/multi-api` - coordinates requests across Claude, Cloudflare, and external APIs
   - **Webhooks**: `/webhooks/:service` - receives webhooks from GitHub, Cloudflare, etc.
   - **Network Utils**: `/network/utils/*` - DNS lookup, ping, trace-route utilities
   - **Integrations**: `/integrations/:service/*` - GitHub, OpenAI, Anthropic API proxying
   - **Convenience**: `/projects`, `/conversations/:projectId`, `/organizations` - simplified shortcuts

### Request Flow

```
Request → IP Whitelist Check → CORS → Logging → Auth/Rate Limit → Route Handler → Claude.ai → Cache → Response
```

### Configuration

All configuration is environment-based (Cloudflare secrets and variables):

**Required Secrets** (set with `npx wrangler secret put`):
- `CLOUDFLARE_API_TOKEN`: For Browser Rendering API and Cloudflare API calls

**Required Vars** (in `wrangler.jsonc`):
- `CLOUDFLARE_ACCOUNT_ID`: Your Cloudflare account ID
- `ENVIRONMENT`: Set to "production" for deployed worker

**Optional Environment Variables**:
- `CLAUDE_SESSION_TOKEN`: Claude session cookie for API authentication
- `CLAUDE_ORG_ID`: Your Claude organization ID
- `ALLOWED_ORIGINS`: Comma-separated list of allowed CORS origins (default: `*`)
- `PROXY_API_KEY`: Required API key for `/api/*` routes (if not set, no auth needed)
- `RATE_LIMIT_REQUESTS`: Max requests per window (default: 100)
- `RATE_LIMIT_WINDOW`: Time window in ms (default: 3600000 = 1 hour)
- `ALLOWED_IPS`: Comma-separated IPs/CIDR ranges (e.g., `192.168.1.0/24,10.0.0.1`)
- `ENABLE_IP_WHITELIST`: Set to "false" to disable IP filtering (default: true if IPs provided)

**KV Bindings** (for advanced features):
- `RATE_LIMITER`: KV namespace for rate limit tracking
- `CACHE_STORE`: KV namespace for response caching

## Key Implementation Details

### Authentication
The worker proxies requests to Claude.ai with authenticated headers including:
- Session cookies (`sessionKey`, `lastActiveOrg`)
- Custom Anthropic headers (device ID, client version, platform info)
- User-Agent spoofing to match Claude desktop app

### Caching Strategy
- Only caches GET requests (idempotent operations)
- Different TTLs per endpoint type:
  - `/projects/count`: 5 minutes
  - `/projects` (without docs): 3 minutes
  - `/docs`: 1 minute
  - `/organizations`: 10 minutes
  - Default: 2 minutes
- Cache keys include method, path, and query string
- Expired entries are automatically cleaned up

### Rate Limiting
- Uses sliding window algorithm with KV storage
- Per-IP tracking (from `CF-Connecting-IP` header)
- Returns headers: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`
- Fails open (allows request) if rate limiter KV is unavailable

### Error Handling
- All errors are logged with request ID for tracing
- Timeout: 30 seconds per request
- Specific error codes: 504 (timeout), 502 (bad gateway), 500 (server error)
- Network utilities have shorter 5s timeouts (DNS/ping) and 3s (trace-route)

## Important Files

- `src/index.ts` - Complete application code
- `package.json` - Dependencies and scripts
- `wrangler.jsonc` - Cloudflare Worker configuration
- `tsconfig.json` - TypeScript configuration
- `deploy.sh` - Deployment script with secret management
- `README.md` - User-facing documentation
- `DATABASE_INTEGRATION.md` - Complete guide for database setup and integration

## Testing

The project uses **Vitest** with Cloudflare's `@cloudflare/vitest-pool-workers` for Worker-specific testing.

```bash
# Run all tests
npm test

# Run tests in watch mode
npm test -- --watch

# Run specific test file
npm test -- src/index.test.ts
```

Test files should be named `*.test.ts` or `*.spec.ts`.

## Deployment

### Local Testing
```bash
npm run dev
# Worker accessible at http://localhost:8787
```

### Production Deployment
```bash
# Method 1: Direct deployment
npm run deploy

# Method 2: Using provided script
./deploy.sh

# Set secrets before first deploy
npx wrangler secret put CLOUDFLARE_API_TOKEN
```

### Monitoring
```bash
# View live logs
npx wrangler tail

# View in Cloudflare dashboard
# Cloudflare > Workers & Pages > claude-project-proxy
```

## Common Development Tasks

### Adding a New Route

1. Add route handler in main app (before `export default app`):
```typescript
app.get('/new-endpoint', async (c) => {
  return c.json({ message: 'success' });
});
```

2. Add to `/endpoints` discovery endpoint for documentation
3. Test locally with `npm run dev`
4. Deploy with `npm run deploy`

### Adding Environment Variables

1. Add to `Env` interface at top of `src/index.ts`
2. For secrets: `npx wrangler secret put VAR_NAME`
3. For public vars: Add to `wrangler.jsonc` under `vars:`
4. Reference in code: `c.env.VAR_NAME`

### Debugging

All operations log to stdout as JSON:
```bash
# Run locally and see logs
npm run dev

# Or tail production logs
npx wrangler tail --format pretty
```

Log format includes: `timestamp`, `level` (info/warn/error), `message`, and `data` object with context.

## Security Considerations

- **Never commit secrets** to version control (use `wrangler secret put`)
- **IP whitelist** protects against unauthorized access
- **API keys** can be required for endpoints via `PROXY_API_KEY`
- **Rate limiting** prevents abuse
- **CORS** is configurable to specific origins
- **Request timeouts** prevent hanging connections (30s default)
- No sensitive data (cookies, auth tokens) logged to console

## Performance Notes

- Single file design keeps build artifact small (~200KB)
- Cloudflare KV operations are fast but have latency (10-50ms typical)
- Rate limiter and cache can be disabled by not providing KV bindings
- Bulk operations process with configurable concurrency (default: 5)
- Network utilities have reduced timeouts to fail fast

## Database Integration

The worker supports multiple database backends for persistent storage:

### Available Options

1. **D1 (Cloudflare SQLite)**
   - Serverless SQLite database
   - Built-in to Cloudflare
   - Best for: Projects < 100GB, SQLite compatibility needed
   - Setup: `npx wrangler d1 create claude-project-db`

2. **Hyperdrive (External Databases)**
   - Connection pooling for PostgreSQL, MySQL, MariaDB
   - External database support
   - Best for: Large datasets, complex queries, existing databases
   - Setup: `npx wrangler hyperdrive create claude-db-pool --connection-string="..."`

### Getting Started

See `DATABASE_INTEGRATION.md` for:
- Step-by-step setup instructions
- SQL schema examples
- Usage in routes
- Monitoring and troubleshooting

### Example: Store KB Stats in Database

```typescript
const dbService = new DatabaseService(c.env.DB, c.env.HYPERDRIVE);
await dbService.query(
  'INSERT INTO projects (id, org_id, knowledge_size) VALUES (?, ?, ?)',
  [projectId, orgId, knowledgeSize]
);
```

## Automation Endpoints (v3.0.0+)

### Overview

The worker provides endpoints for remote automation of Claude.AI projects. These endpoints integrate with the Python automation system to enable:
- Remote job triggering
- Job status tracking
- Scheduled automation
- Webhook-driven automation

### Endpoints

#### POST /automation/run-analysis

Trigger project analysis remotely.

**Request:**
```json
{
  "full_scan": true,
  "target_projects": ["proj-uuid-1", "proj-uuid-2"],
  "quick": false
}
```

**Response:**
```json
{
  "job_id": "job-abc123",
  "status": "queued",
  "message": "Analysis job queued",
  "status_endpoint": "/automation/status/job-abc123",
  "estimated_duration_minutes": 3
}
```

---

#### POST /automation/run-optimization

Trigger optimization remotely.

**Query Parameters:**
- `live` (boolean): Apply changes (default: false = dry-run)

**Request:**
```json
{
  "categories": ["memory", "cleanup"],
  "target_projects": []
}
```

**Response:**
```json
{
  "job_id": "job-def456",
  "status": "queued",
  "dry_run": false,
  "status_endpoint": "/automation/status/job-def456"
}
```

---

#### GET /automation/status/:job_id

Check job status and progress.

**Response (Running):**
```json
{
  "job_id": "job-abc123",
  "status": "running",
  "progress": 65,
  "current_step": "Analyzing project 83/127",
  "started_at": "2025-11-13T10:30:00Z",
  "elapsed_seconds": 135
}
```

**Response (Completed):**
```json
{
  "job_id": "job-abc123",
  "status": "completed",
  "progress": 100,
  "results": {
    "projects_analyzed": 127,
    "opportunities_found": 45
  },
  "started_at": "2025-11-13T10:30:00Z",
  "completed_at": "2025-11-13T10:33:12Z"
}
```

---

#### POST /automation/schedule

Schedule recurring automation.

**Request:**
```json
{
  "action": "optimize",
  "schedule": "daily",
  "time": "02:00:00",
  "timezone": "America/Los_Angeles",
  "enabled": true,
  "config": {
    "categories": ["memory", "cleanup"],
    "dry_run": false
  }
}
```

**Response:**
```json
{
  "schedule_id": "sched-xyz789",
  "next_run": "2025-11-14T02:00:00Z",
  "status_endpoint": "/automation/schedule/sched-xyz789"
}
```

---

#### GET /automation/history

View automation run history.

**Query Parameters:**
- `limit` (number): Max results (default: 20)
- `action` (string): Filter by action type

**Response:**
```json
{
  "runs": [
    {
      "job_id": "job-abc123",
      "action": "analyze",
      "started_at": "2025-11-13T10:30:00Z",
      "completed_at": "2025-11-13T10:33:12Z",
      "status": "completed",
      "results_summary": {...}
    }
  ],
  "total": 2
}
```

---

## Webhook System

### Overview

Webhooks enable event-driven automation. Register webhooks to receive notifications when specific events occur, such as:
- Documents added/deleted
- KB sync completed
- Size thresholds exceeded
- Optimizations completed

### Webhook Endpoints

#### POST /webhooks/register

Register webhook for events.

**Request:**
```json
{
  "url": "https://your-server.com/webhook",
  "events": ["size_threshold_exceeded", "document_added"],
  "secret": "your-secret",
  "filters": {
    "size_threshold_mb": 100
  }
}
```

**Supported Events:**
- `document_added`
- `document_deleted`
- `kb_synced`
- `size_threshold_exceeded`
- `optimization_completed`

**Response:**
```json
{
  "webhook_id": "webhook-123abc",
  "url": "https://your-server.com/webhook",
  "events": ["size_threshold_exceeded", "document_added"],
  "active": true,
  "created_at": "2025-11-13T10:00:00Z"
}
```

---

#### GET /webhooks/deliveries/:webhook_id

View webhook delivery history.

**Response:**
```json
{
  "webhook_id": "webhook-123abc",
  "deliveries": [
    {
      "delivery_id": "del-001",
      "event": "size_threshold_exceeded",
      "delivered_at": "2025-11-13T10:15:30Z",
      "status_code": 200,
      "attempts": 1,
      "response_time_ms": 45
    }
  ]
}
```

---

#### Webhook Security

**HMAC Signature Verification:**

Webhooks include an `X-Webhook-Signature` header with HMAC-SHA256 signature.

**Verify signature (Python):**
```python
import hmac
import hashlib

def verify_webhook(request, secret):
    signature = request.headers.get('X-Webhook-Signature')
    body = request.get_data()
    expected = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(signature, expected)
```

**Headers:**
- `X-Webhook-Signature`: HMAC-SHA256 signature
- `X-Webhook-ID`: Webhook ID
- `X-Event-Type`: Event type
- `X-Delivery-ID`: Unique delivery ID

---

## Integration with Python Automation System

The worker acts as a bridge between external triggers and the Python automation system:

```
External Trigger → Worker Endpoint → Queue Job → Execute Python Script → Store Results → Return Job ID
```

### Storage Requirements

**For automation features:**
- **KV Namespace**: Job status tracking, schedule management
- **D1 Database** (optional): Job history, webhook deliveries

**Setup:**
```bash
# Create KV namespace for jobs
npx wrangler kv:namespace create JOB_STORE

# Add to wrangler.jsonc:
{
  "kv_namespaces": [
    {"binding": "JOB_STORE", "id": "..."}
  ]
}
```

### Deployment Considerations

1. **Environment Variables**: Ensure `CLAUDE_SESSION_TOKEN` and `CLAUDE_ORG_ID` are set
2. **KV Namespace**: Required for job tracking
3. **Webhook Secret**: Set webhook signing secret for security
4. **Rate Limits**: Automation endpoints respect same rate limits as proxy endpoints

---

## Browser Rendering API

Currently not configured. Can be added if browser automation is needed.

---

## Integration Documentation

For complete integration guide and examples, see:
- **Automation System**: `/Users/jwin/cloudflare-setup/claude-ai-automation-system/docs/WORKER_INTEGRATION_GUIDE.md`
- **Code Examples**: `/Users/jwin/cloudflare-setup/claude-ai-automation-system/docs/INTEGRATION_EXAMPLES.md`

**Last Updated**: 2025-11-13
**Worker Version**: 3.0.0+ (with automation endpoints)
