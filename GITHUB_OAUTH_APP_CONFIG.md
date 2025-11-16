# GitHub OAuth App Configuration

## Quick Reference Card

Copy this information when creating your GitHub OAuth App at:
**https://github.com/settings/developers**

---

## OAuth App Settings

| Field | Value |
|-------|-------|
| **Application name** | `Claude Project Proxy MCP` |
| **Homepage URL** | `https://claude-project-proxy.authorityandbrand.workers.dev` |
| **Application description** | `MCP connector for Claude.ai with authenticated access to Claude projects and conversations` |
| **Authorization callback URL** | `https://claude-project-proxy.authorityandbrand.workers.dev/callback` |

---

## After Creating the App

### 1. Note Your Credentials

After clicking "Register application", you'll see:

- **Client ID:** (automatically generated, looks like: `Iv1.a1b2c3d4e5f6g7h8`)
- **Client Secret:** Click "Generate a new client secret" to create one

⚠️ **IMPORTANT:** Copy the Client Secret immediately! GitHub only shows it once.

### 2. Set Worker Secrets

```bash
# From your worker directory
cd /Users/jwin/cloudflare-setup/cloudflare-workers/workers/claude-project-proxy

# Set Client ID
npx wrangler secret put GITHUB_CLIENT_ID
# Paste your Client ID when prompted

# Set Client Secret
npx wrangler secret put GITHUB_CLIENT_SECRET
# Paste your Client Secret when prompted

# Generate and set encryption key
openssl rand -hex 32 | npx wrangler secret put COOKIE_ENCRYPTION_KEY
```

### 3. OAuth App URLs

After setup, your OAuth App will be accessible at:

**Management URL:**
```
https://github.com/settings/applications/[YOUR_CLIENT_ID]
```

**Public Authorization URL:**
```
https://github.com/login/oauth/authorize?client_id=[YOUR_CLIENT_ID]
```

---

## Scopes Requested

The worker requests these GitHub OAuth scopes:

- `read:user` - Read user profile information
- `user:email` - Read user email addresses

These are minimal scopes needed to authenticate users.

---

## Testing Your OAuth App

### 1. Test Authorization Flow

Visit:
```
https://claude-project-proxy.authorityandbrand.workers.dev/authorize
```

Expected flow:
1. Redirects to GitHub login
2. Shows authorization prompt
3. After approval, redirects back to `/callback`
4. Shows success page with your GitHub profile

### 2. Test Authenticated SSE Endpoint

After logging in, test the MCP endpoint:

```bash
# Replace with your actual session cookie from browser
curl -H "Cookie: mcp_session=[YOUR_SESSION_COOKIE]" \
  https://claude-project-proxy.authorityandbrand.workers.dev/sse
```

---

## claude.ai Connector Configuration

Use these values when adding the custom connector in claude.ai:

```json
{
  "name": "Claude Project Proxy",
  "url": "https://claude-project-proxy.authorityandbrand.workers.dev/sse",
  "oauth": {
    "provider": "github",
    "client_id": "[YOUR_GITHUB_CLIENT_ID]",
    "authorize_url": "https://claude-project-proxy.authorityandbrand.workers.dev/authorize"
  }
}
```

**OR** use the web UI:

1. Go to claude.ai → Settings → Integrations
2. Click "Add Custom Connector"
3. Fill in:
   - **Name:** `Claude Project Proxy`
   - **SSE URL:** `https://claude-project-proxy.authorityandbrand.workers.dev/sse`
   - **Authentication:** OAuth
   - **OAuth Provider:** GitHub
   - **Client ID:** `[Your GitHub Client ID from above]`
   - **Authorization URL:** `https://claude-project-proxy.authorityandbrand.workers.dev/authorize`

---

## Security Best Practices

### Client Secret Management

✅ **DO:**
- Store Client Secret in Cloudflare secrets (never in code)
- Rotate Client Secret every 90 days
- Use different OAuth Apps for dev/staging/prod

❌ **DON'T:**
- Commit Client Secret to git
- Share Client Secret in plain text
- Reuse Client Secrets across environments

### OAuth App Settings

✅ **DO:**
- Use HTTPS for all URLs
- Validate the callback URL matches exactly
- Monitor authorized users

❌ **DON'T:**
- Use HTTP (insecure)
- Add multiple callback URLs unless necessary
- Request unnecessary OAuth scopes

---

## Monitoring & Management

### View Authorized Users

Users who have authorized your app:
```
https://github.com/settings/applications/[YOUR_CLIENT_ID]/users
```

### Revoke User Access

Revoke a specific user's access:
```
https://github.com/settings/applications/[YOUR_CLIENT_ID]/users
```

Click "Revoke" next to the user.

### Update OAuth App

Change settings:
```
https://github.com/settings/applications/[YOUR_CLIENT_ID]
```

Changes take effect immediately (no redeploy needed).

---

## Troubleshooting

### "The redirect_uri MUST match the registered callback URL for this application"

**Problem:** Callback URL doesn't match GitHub OAuth App settings

**Solution:**
1. Check GitHub OAuth App callback URL is exactly:
   ```
   https://claude-project-proxy.authorityandbrand.workers.dev/callback
   ```
2. No trailing slash
3. HTTPS protocol
4. Correct domain (workers.dev)

### "Bad verification code"

**Problem:** OAuth code expired or already used

**Solution:**
1. Start OAuth flow again from `/authorize`
2. Don't reuse authorization codes
3. Check system clock is accurate

### "The client_id and/or client_secret passed are incorrect"

**Problem:** Wrong credentials set in worker

**Solution:**
```bash
# Re-set the correct credentials
npx wrangler secret put GITHUB_CLIENT_ID
npx wrangler secret put GITHUB_CLIENT_SECRET
```

---

## Quick Commands

```bash
# Create OAuth App (manual - use GitHub web UI)
https://github.com/settings/developers

# Set up worker secrets
npx wrangler secret put GITHUB_CLIENT_ID
npx wrangler secret put GITHUB_CLIENT_SECRET
openssl rand -hex 32 | npx wrangler secret put COOKIE_ENCRYPTION_KEY

# Create KV namespace
npx wrangler kv:namespace create OAUTH_KV

# Deploy worker
npm run deploy

# Test OAuth flow
open https://claude-project-proxy.authorityandbrand.workers.dev/authorize

# View worker logs
npx wrangler tail
```

---

**Need Help?** See full guide: `OAUTH_SETUP.md`

**Last Updated:** 2025-11-16
