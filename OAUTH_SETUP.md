# OAuth Setup Guide for Claude Project Proxy MCP

This guide walks you through setting up GitHub OAuth authentication for the MCP SSE endpoint.

## Overview

The OAuth implementation protects the `/sse` endpoint with GitHub authentication, allowing users to log in once and use the MCP connector without manual bearer tokens.

**Benefits:**
- ✅ Secure authentication via GitHub OAuth 2.0
- ✅ Session management with encrypted cookies
- ✅ No need for manual API keys
- ✅ Compatible with claude.ai custom connectors

## Prerequisites

- GitHub account
- Cloudflare Worker deployed at: `https://claude-project-proxy.authorityandbrand.workers.dev`
- Wrangler CLI installed (`npm install -g wrangler`)

## Quick Setup (Automated)

Run the automated setup script:

```bash
cd /Users/jwin/cloudflare-setup/cloudflare-workers/workers/claude-project-proxy
./setup-oauth.sh
```

The script will:
1. Guide you through creating a GitHub OAuth App
2. Create the required KV namespace
3. Set up secrets (Client ID, Client Secret, Encryption Key)
4. Update `wrangler.jsonc` configuration
5. Deploy the worker

## Manual Setup

### Step 1: Create GitHub OAuth App

1. Visit https://github.com/settings/developers
2. Click "New OAuth App" (or "OAuth Apps" → "New OAuth App")
3. Fill in the form:
   - **Application name:** `Claude Project Proxy MCP`
   - **Homepage URL:** `https://claude-project-proxy.authorityandbrand.workers.dev`
   - **Authorization callback URL:** `https://claude-project-proxy.authorityandbrand.workers.dev/callback`
4. Click "Register application"
5. Note your **Client ID**
6. Click "Generate a new client secret" and note the **Client Secret**

### Step 2: Create KV Namespace

Create a KV namespace for OAuth state and session storage:

```bash
npx wrangler kv:namespace create OAUTH_KV
```

Output will look like:
```
{ binding = "OAUTH_KV", id = "abc123..." }
```

Copy the `id` value.

### Step 3: Update wrangler.jsonc

Replace the placeholder in `wrangler.jsonc`:

```json
{
  "binding": "OAUTH_KV",
  "id": "YOUR_KV_NAMESPACE_ID_HERE",
  "preview_id": "YOUR_KV_NAMESPACE_ID_HERE"
}
```

### Step 4: Set Secrets

Set the GitHub OAuth credentials as secrets:

```bash
# GitHub Client ID
npx wrangler secret put GITHUB_CLIENT_ID
# Paste your Client ID and press Enter

# GitHub Client Secret
npx wrangler secret put GITHUB_CLIENT_SECRET
# Paste your Client Secret and press Enter

# Generate and set cookie encryption key (one-liner)
openssl rand -hex 32 | npx wrangler secret put COOKIE_ENCRYPTION_KEY
```

### Step 5: Deploy Worker

Deploy the updated worker:

```bash
npm run deploy
# or
npx wrangler deploy
```

## Testing OAuth Flow

### 1. Test Authorization

Visit the authorization endpoint:
```
https://claude-project-proxy.authorityandbrand.workers.dev/authorize
```

You should be redirected to GitHub's login page.

### 2. Authorize the App

1. Log in to GitHub (if not already logged in)
2. Review the permissions requested (read:user, user:email)
3. Click "Authorize [your username]"

### 3. Verify Callback

After authorization, you'll be redirected to the callback URL and see:
```
✓ Authentication Successful!
You've successfully logged in with GitHub.
[Your Name]
[Your Email]
You can now use the MCP connector in claude.ai. This window can be closed.
```

### 4. Test SSE Endpoint

With an active session cookie, test the SSE endpoint:

```bash
curl -i https://claude-project-proxy.authorityandbrand.workers.dev/sse \
  -H "Cookie: mcp_session=YOUR_SESSION_COOKIE"
```

Expected response:
```
HTTP/2 200
content-type: text/event-stream
cache-control: no-cache
connection: keep-alive

event: endpoint
data: {"url":"/message"}

event: message
data: {"tools":[...]}
```

## Configure claude.ai Custom Connector

### Option 1: Using claude.ai Web UI

1. Navigate to https://claude.ai → Settings → Integrations
2. Click "Add Custom Connector"
3. Fill in the form:
   - **Name:** `Claude Project Proxy`
   - **SSE URL:** `https://claude-project-proxy.authorityandbrand.workers.dev/sse`
   - **Authentication:** OAuth
   - **OAuth Provider:** GitHub
   - **Client ID:** `[Your GitHub Client ID]`
   - **Authorization URL:** `https://claude-project-proxy.authorityandbrand.workers.dev/authorize`

### Option 2: Using Configuration JSON

```json
{
  "name": "Claude Project Proxy",
  "url": "https://claude-project-proxy.authorityandbrand.workers.dev/sse",
  "oauth": {
    "provider": "github",
    "client_id": "YOUR_GITHUB_CLIENT_ID",
    "authorize_url": "https://claude-project-proxy.authorityandbrand.workers.dev/authorize"
  }
}
```

## OAuth Endpoints

The worker provides these OAuth-related endpoints:

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/authorize` | GET | Initiates GitHub OAuth flow |
| `/callback` | GET | Handles OAuth callback from GitHub |
| `/logout` | GET | Logs out user and clears session |
| `/sse` | GET/POST | MCP SSE endpoint (OAuth protected) |

## Security Features

### PKCE (Proof Key for Code Exchange)

The OAuth flow uses PKCE for additional security:
- Code verifier generated on authorization
- Code challenge sent to GitHub
- Prevents authorization code interception attacks

### Session Management

Sessions are stored in KV with:
- **Encrypted cookies:** Session tokens encrypted with `COOKIE_ENCRYPTION_KEY`
- **HttpOnly flag:** Prevents JavaScript access
- **Secure flag:** Requires HTTPS
- **SameSite=Lax:** CSRF protection
- **30-day expiration:** Configurable session lifetime

### State Validation

OAuth state parameters are:
- Stored in KV for 10 minutes
- Validated on callback
- Deleted after use (one-time use)

## Troubleshooting

### "OAuth not configured" Error

**Problem:** Worker returns 500 error with "OAuth not configured"

**Solution:**
1. Verify secrets are set:
   ```bash
   npx wrangler secret list
   ```
2. Should see: `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `COOKIE_ENCRYPTION_KEY`
3. If missing, set them using `npx wrangler secret put`

### "Invalid state parameter" Error

**Problem:** Callback returns 400 error with "Invalid state parameter"

**Solution:**
1. Ensure `OAUTH_KV` namespace is configured in `wrangler.jsonc`
2. Verify KV binding:
   ```bash
   npx wrangler kv:namespace list
   ```
3. Check that the KV namespace ID matches in `wrangler.jsonc`

### Callback URL Mismatch

**Problem:** GitHub shows "The redirect_uri MUST match the registered callback URL"

**Solution:**
1. Ensure GitHub OAuth App callback URL is exactly:
   ```
   https://claude-project-proxy.authorityandbrand.workers.dev/callback
   ```
2. No trailing slash
3. HTTPS (not HTTP)

### Session Not Persisting

**Problem:** User gets logged out immediately

**Solution:**
1. Check `COOKIE_ENCRYPTION_KEY` is set
2. Verify cookies are being set (check browser DevTools → Network → Response Headers)
3. Ensure worker is deployed with latest code

### SSE Endpoint Returns 401

**Problem:** Even after OAuth login, `/sse` returns "Authentication required"

**Solution:**
1. Verify session cookie is being sent (check Request Headers)
2. Check KV namespace has the session:
   ```bash
   npx wrangler kv:key list --binding OAUTH_KV
   ```
3. Look for keys starting with `session:`

## Monitoring

### View OAuth Sessions

List active sessions in KV:

```bash
npx wrangler kv:key list --binding OAUTH_KV --prefix "session:"
```

### View OAuth States

List pending OAuth states:

```bash
npx wrangler kv:key list --binding OAUTH_KV --prefix "oauth_state:"
```

### Check Logs

Tail worker logs in real-time:

```bash
npx wrangler tail
```

Filter for OAuth-related logs:

```bash
npx wrangler tail --format pretty | grep -i oauth
```

## Configuration Reference

### Environment Variables

| Variable | Type | Description |
|----------|------|-------------|
| `GITHUB_CLIENT_ID` | Secret | GitHub OAuth App Client ID |
| `GITHUB_CLIENT_SECRET` | Secret | GitHub OAuth App Client Secret |
| `COOKIE_ENCRYPTION_KEY` | Secret | 64-character hex string for cookie encryption |

### KV Namespaces

| Binding | Purpose |
|---------|---------|
| `OAUTH_KV` | Stores OAuth states and user sessions |

### OAuth Flow Diagram

```
User → /authorize → GitHub Login → /callback → Session Cookie → /sse (authenticated)
```

## Advanced Configuration

### Custom Session Expiration

Edit `src/oauth-handler.ts` to change session duration:

```typescript
await this.env.OAUTH_KV.put(
  `session:${sessionToken}`,
  JSON.stringify({...}),
  {
    expirationTtl: 86400 * 7, // Change to 7 days (default is 30)
  }
);
```

### Additional OAuth Scopes

To request more GitHub permissions, edit `src/oauth-handler.ts`:

```typescript
authUrl.searchParams.set("scope", "read:user user:email repo"); // Add "repo" scope
```

### Custom Callback Page

Customize the success page in `src/oauth-handler.ts` by editing the HTML in the `callback()` method.

## GitHub OAuth App Management

### View App Settings

Visit your OAuth App:
```
https://github.com/settings/developers
```

Click on "Claude Project Proxy MCP"

### Rotate Client Secret

1. Click "Generate a new client secret"
2. Copy the new secret
3. Update worker secret:
   ```bash
   npx wrangler secret put GITHUB_CLIENT_SECRET
   ```
4. Old secret remains valid for 24 hours

### Revoke User Access

Users can revoke access at:
```
https://github.com/settings/applications
```

## Updating OAuth Configuration

After making changes to OAuth code:

1. **Edit code:** Modify files in `src/`
2. **Test locally:**
   ```bash
   npm run dev
   ```
3. **Deploy:**
   ```bash
   npm run deploy
   ```
4. **Verify:** Test the OAuth flow again

## Resources

- [Cloudflare MCP Server Guide](https://developers.cloudflare.com/agents/guides/remote-mcp-server/)
- [GitHub OAuth Apps Documentation](https://docs.github.com/en/apps/oauth-apps)
- [Cloudflare Workers KV](https://developers.cloudflare.com/kv/)
- [OAuth 2.0 RFC](https://datatracker.ietf.org/doc/html/rfc6749)
- [PKCE RFC](https://datatracker.ietf.org/doc/html/rfc7636)

## Support

If you encounter issues:

1. Check the [Troubleshooting](#troubleshooting) section
2. Review worker logs: `npx wrangler tail`
3. Verify all secrets are set: `npx wrangler secret list`
4. Ensure KV namespace is configured correctly

---

**Last Updated:** 2025-11-16
**Worker Version:** 3.1.0 (with OAuth support)
