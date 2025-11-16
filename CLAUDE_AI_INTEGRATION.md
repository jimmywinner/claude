# Claude AI Web Platform Integration

## Overview

This Cloudflare Worker is now configured to provide authenticated Claude API access for claude.ai web platform Projects.

## Configuration Complete

### ✅ Fixed Issues
1. **JSON Syntax Error**: Removed trailing comma from `wrangler.jsonc` line 42
2. **Claude Credentials**: Configured as Worker Secrets
3. **Authentication**: Worker now supports both `CLAUDE_SESSION_TOKEN` and `CLAUDE_SESSION_KEY` (alias)
4. **IP Whitelist**: Updated to allow current IP address

### 🔐 Configured Secrets

```bash
# Claude Authentication
CLAUDE_ORG_ID=f1f8a19a-2cfe-46d4-90ac-7e923275f907
CLAUDE_SESSION_KEY=YOUR_CLAUDE_SESSION_KEY

# Also stored as CLAUDE_SESSION_TOKEN (fallback)
# Other secrets: CLOUDFLARE_API_TOKEN, PROXY_API_KEY
```

### 📍 Worker URL

**Deployed Worker**: `https://claude-project-proxy.authorityandbrand.workers.dev`

**Version**: 3.0.0
**Status**: ✅ Healthy (`claudeAuth: true`)

## Available Endpoints for Claude.ai Projects

### Core Endpoints

#### 1. List All Projects
```bash
GET https://claude-project-proxy.authorityandbrand.workers.dev/projects
```

**Response**: Array of all projects with metadata
```json
[
  {
    "uuid": "019a8dd7-179e-7635-a852-7bba44d18c06",
    "name": "new",
    "description": "",
    "is_private": true,
    "creator": { "uuid": "...", "full_name": "Jim" },
    "created_at": "2025-11-16T18:04:35.112729Z"
  }
]
```

#### 2. Get Project Conversations
```bash
GET https://claude-project-proxy.authorityandbrand.workers.dev/conversations/{projectId}
```

#### 3. Health Check
```bash
GET https://claude-project-proxy.authorityandbrand.workers.dev/health
```

**Response**:
```json
{
  "status": "healthy",
  "features": {
    "claudeAuth": true,
    "rateLimit": true,
    "caching": true
  }
}
```

### Proxy Endpoints

All Claude.ai API endpoints are available via:
```bash
GET /api/{endpoint}
POST /api/{endpoint}
```

Examples:
```bash
# Get organizations
GET https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations

# Create a project
POST https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/{org_id}/projects

# Get project docs
GET https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/{org_id}/projects/{project_id}/docs
```

### Advanced Features

#### Bulk Operations
```bash
POST https://claude-project-proxy.authorityandbrand.workers.dev/bulk
```

**Request**:
```json
{
  "requests": [
    { "method": "GET", "url": "/api/organizations" },
    { "method": "GET", "url": "/projects" }
  ],
  "concurrency": 5
}
```

#### Network Orchestration
```bash
POST https://claude-project-proxy.authorityandbrand.workers.dev/network/multi-api
```

Coordinates requests across Claude, Cloudflare, and external APIs.

## Security & Access Control

### IP Whitelist
The worker has IP whitelisting enabled. Currently allowed IPs:
- `104.155.178.59`
- `34.30.49.235`
- `104.10.167.7`
- `2600:1702:5230:3000:b0f3:703a:b335:71a5`
- `2600:1702:5230:3000:7d0c:8d4d:c203:70d6`
- `2600:1702:5230:3000:915f:837e:d20:f620`

To add more IPs, update `ALLOWED_IPS` in `wrangler.jsonc` and redeploy.

### Rate Limiting
- **Enabled**: Yes (via KV namespace)
- **Default Limit**: 100 requests per hour per IP
- **Headers**: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`

### CORS
Allowed origins:
- `https://claude.ai`
- `https://authorityandbrand.com`
- `http://localhost:3000`

## Using from Claude.ai Projects

### Example: Fetch Projects
```javascript
// In a Claude.ai Project conversation
fetch('https://claude-project-proxy.authorityandbrand.workers.dev/projects')
  .then(res => res.json())
  .then(projects => {
    console.log(`Found ${projects.length} projects`);
    projects.forEach(p => console.log(`- ${p.name} (${p.uuid})`));
  });
```

### Example: Get Conversations
```javascript
const projectId = '019a8dd7-179e-7635-a852-7bba44d18c06';
fetch(`https://claude-project-proxy.authorityandbrand.workers.dev/conversations/${projectId}`)
  .then(res => res.json())
  .then(conversations => {
    console.log(`Project has ${conversations.length} conversations`);
  });
```

### Example: Create a New Document
```javascript
const orgId = 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';
const projectId = '019a8dd7-179e-7635-a852-7bba44d18c06';

fetch(`https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/${orgId}/projects/${projectId}/docs`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    file_name: 'test.md',
    content: 'Hello from claude.ai Projects!'
  })
})
.then(res => res.json())
.then(doc => console.log('Created document:', doc));
```

## Monitoring & Debugging

### View Live Logs
```bash
npx wrangler tail
```

### Check Worker Status
```bash
curl https://claude-project-proxy.authorityandbrand.workers.dev/health
```

### Analytics Dashboard
Visit Cloudflare Dashboard:
- Workers & Pages > claude-project-proxy
- Real-time metrics, logs, and performance data

## Maintenance

### Update Secrets
```bash
# Update Claude session token
npx wrangler secret put CLAUDE_SESSION_KEY

# Update other secrets
npx wrangler secret put CLOUDFLARE_API_TOKEN
```

### Redeploy Worker
```bash
npm run deploy
# or
npx wrangler deploy
```

### Update IP Whitelist
1. Edit `ALLOWED_IPS` in `wrangler.jsonc`
2. Redeploy: `npx wrangler deploy`

## Troubleshooting

### "Access denied" Error
**Cause**: Your IP is not in the whitelist
**Solution**: Add your IP to `ALLOWED_IPS` in `wrangler.jsonc`

### "claudeAuth: false" in Health Check
**Cause**: Missing or invalid Claude credentials
**Solution**: Run `npx wrangler secret put CLAUDE_SESSION_KEY`

### Rate Limit Exceeded
**Cause**: Too many requests from your IP
**Headers**: Check `X-RateLimit-Reset` for when limit resets
**Solution**: Wait for reset or contact admin to increase limit

---

**Last Updated**: 2025-11-16
**Worker Version**: 3.0.0
**Deployment**: https://claude-project-proxy.authorityandbrand.workers.dev
