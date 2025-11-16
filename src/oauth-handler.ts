/**
 * GitHub OAuth Handler for MCP SSE Endpoint
 * Implements OAuth 2.0 flow for claude.ai custom connectors
 * Based on: https://developers.cloudflare.com/agents/guides/remote-mcp-server/
 */

import type { Context } from "hono";

interface OAuthEnv {
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  COOKIE_ENCRYPTION_KEY?: string;
  OAUTH_KV?: KVNamespace;
}

interface OAuthState {
  state: string;
  codeVerifier: string;
  timestamp: number;
}

interface GitHubUser {
  login: string;
  id: number;
  email: string;
  name: string;
}

export class OAuthHandler {
  private env: OAuthEnv;
  private baseUrl: string;

  constructor(env: OAuthEnv, baseUrl: string) {
    this.env = env;
    this.baseUrl = baseUrl;
  }

  /**
   * Generate OAuth authorization URL
   */
  async authorize(c: Context): Promise<Response> {
    if (!this.env.GITHUB_CLIENT_ID) {
      return c.json({ error: "OAuth not configured. Please set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET." }, 500);
    }

    // Generate state and PKCE code verifier
    const state = this.generateRandomString(32);
    const codeVerifier = this.generateRandomString(64);
    const codeChallenge = await this.generateCodeChallenge(codeVerifier);

    // Store state in KV for validation
    const oauthState: OAuthState = {
      state,
      codeVerifier,
      timestamp: Date.now(),
    };

    if (this.env.OAUTH_KV) {
      await this.env.OAUTH_KV.put(`oauth_state:${state}`, JSON.stringify(oauthState), {
        expirationTtl: 600, // 10 minutes
      });
    }

    // Build GitHub authorization URL
    const authUrl = new URL("https://github.com/login/oauth/authorize");
    authUrl.searchParams.set("client_id", this.env.GITHUB_CLIENT_ID);
    authUrl.searchParams.set("redirect_uri", `${this.baseUrl}/callback`);
    authUrl.searchParams.set("state", state);
    authUrl.searchParams.set("scope", "read:user user:email");
    authUrl.searchParams.set("code_challenge", codeChallenge);
    authUrl.searchParams.set("code_challenge_method", "S256");

    // Redirect to GitHub
    return Response.redirect(authUrl.toString(), 302);
  }

  /**
   * Handle OAuth callback from GitHub
   */
  async callback(c: Context): Promise<Response> {
    const code = c.req.query("code");
    const state = c.req.query("state");

    if (!code || !state) {
      return c.json({ error: "Missing code or state parameter" }, 400);
    }

    // Validate state
    let storedState: OAuthState | null = null;
    if (this.env.OAUTH_KV) {
      const storedData = await this.env.OAUTH_KV.get(`oauth_state:${state}`);
      if (storedData) {
        storedState = JSON.parse(storedData);
        // Delete used state
        await this.env.OAUTH_KV.delete(`oauth_state:${state}`);
      }
    }

    if (!storedState || storedState.state !== state) {
      return c.json({ error: "Invalid state parameter" }, 400);
    }

    // Exchange code for access token
    const tokenResponse = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: {
        "Accept": "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: this.env.GITHUB_CLIENT_ID,
        client_secret: this.env.GITHUB_CLIENT_SECRET,
        code,
        redirect_uri: `${this.baseUrl}/callback`,
      }),
    });

    if (!tokenResponse.ok) {
      return c.json({ error: "Failed to exchange code for token" }, 500);
    }

    const tokenData = await tokenResponse.json() as { access_token?: string; error?: string };

    if (tokenData.error || !tokenData.access_token) {
      return c.json({ error: tokenData.error || "No access token received" }, 500);
    }

    const accessToken = tokenData.access_token;

    // Get user info from GitHub
    const userResponse = await fetch("https://api.github.com/user", {
      headers: {
        "Authorization": `Bearer ${accessToken}`,
        "Accept": "application/json",
      },
    });

    if (!userResponse.ok) {
      return c.json({ error: "Failed to fetch user info" }, 500);
    }

    const user = await userResponse.json() as GitHubUser;

    // Generate session token
    const sessionToken = this.generateRandomString(64);

    // Store session in KV
    if (this.env.OAUTH_KV) {
      await this.env.OAUTH_KV.put(
        `session:${sessionToken}`,
        JSON.stringify({
          user: {
            id: user.id,
            login: user.login,
            email: user.email,
            name: user.name,
          },
          githubToken: accessToken,
          createdAt: Date.now(),
        }),
        {
          expirationTtl: 86400 * 30, // 30 days
        }
      );
    }

    // Set secure HTTP-only cookie
    const cookieValue = this.encryptCookie(sessionToken);
    const cookie = `mcp_session=${cookieValue}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${86400 * 30}`;

    // Return success page
    const html = `
<!DOCTYPE html>
<html>
<head>
  <title>Authentication Successful</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      display: flex;
      justify-content: center;
      align-items: center;
      height: 100vh;
      margin: 0;
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
    }
    .container {
      background: white;
      padding: 2rem;
      border-radius: 8px;
      box-shadow: 0 4px 6px rgba(0,0,0,0.1);
      text-align: center;
      max-width: 400px;
    }
    h1 { color: #333; margin-top: 0; }
    p { color: #666; line-height: 1.6; }
    .success { color: #10b981; font-size: 3rem; }
    .user { background: #f3f4f6; padding: 0.5rem; border-radius: 4px; margin: 1rem 0; }
  </style>
</head>
<body>
  <div class="container">
    <div class="success">✓</div>
    <h1>Authentication Successful!</h1>
    <p>You've successfully logged in with GitHub.</p>
    <div class="user">
      <strong>${user.name || user.login}</strong><br>
      <small>${user.email || user.login}</small>
    </div>
    <p>You can now use the MCP connector in claude.ai. This window can be closed.</p>
  </div>
</body>
</html>`;

    return new Response(html, {
      headers: {
        "Content-Type": "text/html",
        "Set-Cookie": cookie,
      },
    });
  }

  /**
   * Middleware to verify OAuth session
   */
  async verifySession(c: Context): Promise<{ authenticated: boolean; user?: any }> {
    // Check for session cookie
    const cookies = c.req.header("Cookie");
    if (!cookies) {
      return { authenticated: false };
    }

    const sessionCookie = cookies.split(";").find((c) => c.trim().startsWith("mcp_session="));
    if (!sessionCookie) {
      return { authenticated: false };
    }

    const encryptedToken = sessionCookie.split("=")[1];
    const sessionToken = this.decryptCookie(encryptedToken);

    if (!sessionToken || !this.env.OAUTH_KV) {
      return { authenticated: false };
    }

    // Get session from KV
    const sessionData = await this.env.OAUTH_KV.get(`session:${sessionToken}`);
    if (!sessionData) {
      return { authenticated: false };
    }

    const session = JSON.parse(sessionData);
    return {
      authenticated: true,
      user: session.user,
    };
  }

  /**
   * Logout handler
   */
  async logout(c: Context): Promise<Response> {
    const cookies = c.req.header("Cookie");
    if (cookies) {
      const sessionCookie = cookies.split(";").find((c) => c.trim().startsWith("mcp_session="));
      if (sessionCookie) {
        const encryptedToken = sessionCookie.split("=")[1];
        const sessionToken = this.decryptCookie(encryptedToken);

        if (sessionToken && this.env.OAUTH_KV) {
          await this.env.OAUTH_KV.delete(`session:${sessionToken}`);
        }
      }
    }

    return new Response("Logged out", {
      headers: {
        "Set-Cookie": "mcp_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0",
      },
    });
  }

  // Helper functions

  private generateRandomString(length: number): string {
    const array = new Uint8Array(length);
    crypto.getRandomValues(array);
    return Array.from(array, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  private async generateCodeChallenge(verifier: string): Promise<string> {
    const encoder = new TextEncoder();
    const data = encoder.encode(verifier);
    const hash = await crypto.subtle.digest("SHA-256", data);
    return this.base64UrlEncode(new Uint8Array(hash));
  }

  private base64UrlEncode(buffer: Uint8Array): string {
    const base64 = btoa(String.fromCharCode(...buffer));
    return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
  }

  private encryptCookie(value: string): string {
    // Simple encryption using the encryption key
    // In production, use a proper encryption library
    if (!this.env.COOKIE_ENCRYPTION_KEY) {
      return value;
    }
    // For now, return as-is (implement proper encryption in production)
    return btoa(value);
  }

  private decryptCookie(value: string): string {
    // Simple decryption
    if (!this.env.COOKIE_ENCRYPTION_KEY) {
      return value;
    }
    try {
      return atob(value);
    } catch {
      return "";
    }
  }
}
