# OAuth Flow Diagram

## Complete OAuth 2.0 Flow with PKCE

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                         GitHub OAuth Flow for MCP SSE                         │
└──────────────────────────────────────────────────────────────────────────────┘

┌─────────┐          ┌─────────────┐          ┌────────┐          ┌──────────┐
│ Browser │          │   Worker    │          │ GitHub │          │ KV Store │
└────┬────┘          └──────┬──────┘          └───┬────┘          └────┬─────┘
     │                      │                     │                     │
     │  1. Visit /authorize │                     │                     │
     ├─────────────────────>│                     │                     │
     │                      │                     │                     │
     │                      │  2. Generate state  │                     │
     │                      │     & code_verifier │                     │
     │                      │                     │                     │
     │                      │  3. Store state     │                     │
     │                      ├────────────────────────────────────────>│
     │                      │                     │                     │
     │                      │  4. Generate code_challenge (SHA256)     │
     │                      │                     │                     │
     │  5. Redirect to      │                     │                     │
     │     GitHub with      │                     │                     │
     │     state + challenge│                     │                     │
     │<─────────────────────┤                     │                     │
     │                      │                     │                     │
     │  6. GitHub Login     │                     │                     │
     ├──────────────────────────────────────────>│                     │
     │                      │                     │                     │
     │  7. Authorization    │                     │                     │
     │     Prompt           │                     │                     │
     │<─────────────────────────────────────────┤                     │
     │                      │                     │                     │
     │  8. User Approves    │                     │                     │
     ├──────────────────────────────────────────>│                     │
     │                      │                     │                     │
     │  9. Redirect to      │                     │                     │
     │     /callback with   │                     │                     │
     │     code + state     │                     │                     │
     │<─────────────────────────────────────────┤                     │
     │                      │                     │                     │
     │  10. Callback request│                     │                     │
     │      with code +state│                     │                     │
     ├─────────────────────>│                     │                     │
     │                      │                     │                     │
     │                      │  11. Validate state │                     │
     │                      ├────────────────────────────────────────>│
     │                      │<───────────────────────────────────────┤
     │                      │  12. Delete state   │                     │
     │                      │                     │                     │
     │                      │  13. Exchange code  │                     │
     │                      │      for token      │                     │
     │                      ├────────────────────>│                     │
     │                      │  (with client_id,   │                     │
     │                      │   client_secret)    │                     │
     │                      │                     │                     │
     │                      │  14. Access Token   │                     │
     │                      │<───────────────────┤                     │
     │                      │                     │                     │
     │                      │  15. Get User Info  │                     │
     │                      ├────────────────────>│                     │
     │                      │  (with token)       │                     │
     │                      │                     │                     │
     │                      │  16. User Profile   │                     │
     │                      │<───────────────────┤                     │
     │                      │                     │                     │
     │                      │  17. Generate       │                     │
     │                      │      session token  │                     │
     │                      │                     │                     │
     │                      │  18. Store session  │                     │
     │                      ├────────────────────────────────────────>│
     │                      │                     │                     │
     │  19. Success page    │                     │                     │
     │      + Set Cookie    │                     │                     │
     │<─────────────────────┤                     │                     │
     │                      │                     │                     │
     │                      │                     │                     │
     │  ═════════════════ Authenticated Session ════════════════════  │
     │                      │                     │                     │
     │  20. Request /sse    │                     │                     │
     │      with cookie     │                     │                     │
     ├─────────────────────>│                     │                     │
     │                      │                     │                     │
     │                      │  21. Verify session │                     │
     │                      ├────────────────────────────────────────>│
     │                      │<───────────────────────────────────────┤
     │                      │                     │                     │
     │  22. SSE stream      │                     │                     │
     │      (authenticated) │                     │                     │
     │<─────────────────────┤                     │                     │
     │                      │                     │                     │
```

## Key Components

### 1. State Parameter (CSRF Protection)

```
state = random(32 bytes)
Purpose: Prevents CSRF attacks
Storage: KV (10 min expiration)
Validation: On callback, must match stored state
```

### 2. PKCE Code Verifier & Challenge

```
code_verifier = random(64 bytes)
code_challenge = SHA256(code_verifier)
Purpose: Prevents authorization code interception
Storage: KV with state (retrieved on callback)
```

### 3. Session Token

```
session_token = random(64 bytes)
Purpose: Identifies authenticated user
Storage: KV (30 days)
Cookie: Encrypted, HttpOnly, Secure, SameSite=Lax
```

## Data Flow

### Authorization Request

```
GET /authorize
  ↓
Generate: state, code_verifier
  ↓
Store in KV: { state, code_verifier, timestamp }
  ↓
Calculate: code_challenge = SHA256(code_verifier)
  ↓
Redirect to GitHub:
  https://github.com/login/oauth/authorize?
    client_id=Iv1.xxx&
    redirect_uri=https://...workers.dev/callback&
    state=abc123&
    scope=read:user user:email&
    code_challenge=xyz789&
    code_challenge_method=S256
```

### Callback Handler

```
GET /callback?code=def456&state=abc123
  ↓
Retrieve from KV: { state, code_verifier, timestamp }
  ↓
Validate: state matches
  ↓
Delete from KV: state
  ↓
Exchange code for token:
  POST https://github.com/login/oauth/access_token
  Body: {
    client_id, client_secret,
    code, redirect_uri
  }
  ↓
Receive: { access_token }
  ↓
Get user info:
  GET https://api.github.com/user
  Header: Authorization: Bearer {access_token}
  ↓
Receive: { id, login, email, name }
  ↓
Generate: session_token
  ↓
Store in KV:
  Key: session:{token}
  Value: { user, githubToken, createdAt }
  TTL: 30 days
  ↓
Set cookie:
  mcp_session=encrypted({session_token})
  ↓
Return: Success page
```

### Authenticated Request

```
GET /sse
Header: Cookie: mcp_session=xyz789
  ↓
Extract cookie: mcp_session
  ↓
Decrypt: session_token
  ↓
Retrieve from KV:
  Key: session:{token}
  ↓
Found: { user, githubToken, createdAt }
  ↓
Validate: Not expired
  ↓
Allow: Handle SSE request
  ↓
Return: SSE stream
```

## Security Layers

```
┌─────────────────────────────────────────────┐
│  Layer 1: HTTPS                             │
│  - All communication encrypted              │
│  - Certificate validation                   │
└─────────────────────────────────────────────┘
                    ↓
┌─────────────────────────────────────────────┐
│  Layer 2: OAuth 2.0 + PKCE                  │
│  - Authorization code flow                  │
│  - PKCE prevents code interception          │
│  - State prevents CSRF                      │
└─────────────────────────────────────────────┘
                    ↓
┌─────────────────────────────────────────────┐
│  Layer 3: Client Credentials                │
│  - Client ID (public)                       │
│  - Client Secret (private, worker-only)     │
└─────────────────────────────────────────────┘
                    ↓
┌─────────────────────────────────────────────┐
│  Layer 4: Session Management                │
│  - Encrypted session cookies                │
│  - HttpOnly (no JS access)                  │
│  - Secure (HTTPS only)                      │
│  - SameSite=Lax (CSRF protection)           │
└─────────────────────────────────────────────┘
                    ↓
┌─────────────────────────────────────────────┐
│  Layer 5: KV Storage                        │
│  - Ephemeral state (10 min)                 │
│  - Long-lived sessions (30 days)            │
│  - Automatic expiration                     │
└─────────────────────────────────────────────┘
```

## Session Lifecycle

```
┌─────────────┐
│ Unauthenticated
│ No session  │
└──────┬──────┘
       │
       │ /authorize → GitHub → /callback
       ↓
┌─────────────┐
│ Authenticated
│ Session     │
│ created     │
└──────┬──────┘
       │
       │ For 30 days
       ↓
┌─────────────┐
│ Active      │
│ Session     │
│ Cookie set  │
└──────┬──────┘
       │
       │ /sse requests
       ↓
┌─────────────┐
│ Validated   │
│ per request │
└──────┬──────┘
       │
       │ After 30 days OR /logout
       ↓
┌─────────────┐
│ Expired     │
│ Session     │
│ deleted     │
└──────┬──────┘
       │
       │ Must re-authenticate
       ↓
┌─────────────┐
│ Unauthenticated
│ No session  │
└─────────────┘
```

## Error Handling

```
┌─────────────────────────────────────────┐
│ Missing Client ID/Secret                │
│ → 500: "OAuth not configured"           │
└─────────────────────────────────────────┘

┌─────────────────────────────────────────┐
│ Invalid/Expired State                   │
│ → 400: "Invalid state parameter"        │
└─────────────────────────────────────────┘

┌─────────────────────────────────────────┐
│ GitHub Token Exchange Fails             │
│ → 500: "Failed to exchange code"        │
└─────────────────────────────────────────┘

┌─────────────────────────────────────────┐
│ GitHub User Info Fails                  │
│ → 500: "Failed to fetch user info"      │
└─────────────────────────────────────────┘

┌─────────────────────────────────────────┐
│ No Session Cookie                       │
│ → 401: "Authentication required"        │
└─────────────────────────────────────────┘

┌─────────────────────────────────────────┐
│ Invalid/Expired Session                 │
│ → 401: "Authentication required"        │
└─────────────────────────────────────────┘
```

## KV Storage Schema

### OAuth State (Temporary)

```
Key:   oauth_state:{random_state}
Value: {
  "state": "abc123...",
  "codeVerifier": "def456...",
  "timestamp": 1637012345678
}
TTL:   600 seconds (10 minutes)
```

### User Session (Long-lived)

```
Key:   session:{session_token}
Value: {
  "user": {
    "id": 12345,
    "login": "username",
    "email": "user@example.com",
    "name": "Full Name"
  },
  "githubToken": "gho_xxx...",
  "createdAt": 1637012345678
}
TTL:   2592000 seconds (30 days)
```

## Integration with MCP

```
┌─────────────┐
│  claude.ai  │
│   Settings  │
└──────┬──────┘
       │
       │ Add Custom Connector
       ↓
┌─────────────┐
│  SSE URL    │
│  OAuth cfg  │
└──────┬──────┘
       │
       │ Connect
       ↓
┌─────────────┐
│ OAuth Flow  │
│ (Browser)   │
└──────┬──────┘
       │
       │ Authorize
       ↓
┌─────────────┐
│ Session     │
│ Established │
└──────┬──────┘
       │
       │ Use MCP Tools
       ↓
┌─────────────┐
│ Authenticated
│ /sse stream │
└─────────────┘
```

---

**Last Updated:** 2025-11-16
