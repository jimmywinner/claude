// src/index.ts - Enhanced Claude API Proxy
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { poweredBy } from 'hono/powered-by';
import { IntegrationRoutesHandler } from './integration-routes';
import { handleSSE } from './mcp-sse';
import { OAuthHandler } from './oauth-handler';

interface Env {
  CLAUDE_SESSION_TOKEN?: string;
  CLAUDE_SESSION_KEY?: string; // Alias for CLAUDE_SESSION_TOKEN (for compatibility)
  CLAUDE_ORG_ID?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  CLOUDFLARE_API_TOKEN?: string;
  ENVIRONMENT?: string;
  ALLOWED_ORIGINS?: string;
  PROXY_API_KEY?: string;
  RATE_LIMIT_REQUESTS?: string;
  RATE_LIMIT_WINDOW?: string;
  // IP whitelist configuration
  ALLOWED_IPS?: string; // Comma-separated list of IPs/CIDR ranges
  ENABLE_IP_WHITELIST?: string; // 'true' or 'false'
  // KV for rate limiting and caching
  RATE_LIMITER?: KVNamespace;
  CACHE_STORE?: KVNamespace;
  // KB Automation KV storage
  CATALOG_STORE?: KVNamespace;
  // OAuth configuration
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  COOKIE_ENCRYPTION_KEY?: string;
  OAUTH_KV?: KVNamespace;
  // Database Bindings
  DB?: D1Database; // Cloudflare D1 database
  HYPERDRIVE?: Hyperdrive; // Hyperdrive for external databases (PostgreSQL, MySQL)
  // Database Configuration
  DATABASE_TYPE?: string; // 'd1' | 'hyperdrive' | 'postgresql' | 'mysql'
  DATABASE_URL?: string; // Connection string for external databases
  DATABASE_ENABLE?: string; // 'true' | 'false'
  // R2 Object Storage
  R2_BUCKET?: R2Bucket; // R2 bucket for file storage
}

// Helper function to get session token (supports both naming conventions)
function getSessionToken(env: Env): string | undefined {
  return env.CLAUDE_SESSION_TOKEN || env.CLAUDE_SESSION_KEY;
}

// Enhanced Database Service for D1 Operations with CRUD support
class DatabaseService {
  constructor(private db?: D1Database, private hyperdrive?: Hyperdrive) {}

  // Query - SELECT operations
  async query<T = any>(sql: string, params?: any[]): Promise<{ results: T[]; success: boolean; duration: number }> {
    const start = Date.now();
    
    if (!this.db && !this.hyperdrive) {
      throw new Error('No database configured');
    }

    try {
      if (this.db) {
        const stmt = this.db.prepare(sql);
        const result = params ? await stmt.bind(...params).all() : await stmt.all();
        const duration = Date.now() - start;

        ProxyLogger.info('Database query executed', {
          duration,
          resultCount: result.results?.length || 0,
          sql: sql.substring(0, 80)
        });

        return {
          results: (result.results || []) as T[],
          success: result.success !== false,
          duration
        };
      } else if (this.hyperdrive) {
        throw new Error('Hyperdrive support requires additional configuration');
      }
    } catch (error) {
      const duration = Date.now() - start;
      ProxyLogger.error('Database query error', {
        error: error instanceof Error ? error.message : 'Unknown error',
        sql: sql.substring(0, 100),
        duration
      });
      throw error;
    }
  }

  // Insert - CREATE operations
  async insert<T = any>(table: string, data: Record<string, any>): Promise<{ id?: string; success: boolean }> {
    if (!this.db) throw new Error('D1 database not configured');

    const columns = Object.keys(data);
    const values = Object.values(data);
    const placeholders = columns.map(() => '?').join(',');

    const sql = `INSERT INTO ${table} (${columns.join(',')}) VALUES (${placeholders})`;

    try {
      const result = await this.db.prepare(sql).bind(...values).run();

      ProxyLogger.info('Database insert executed', {
        table,
        success: result.success,
        meta: result.meta
      });

      return {
        id: result.meta?.id?.toString(),
        success: result.success !== false
      };
    } catch (error) {
      ProxyLogger.error('Database insert error', {
        table,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  // Update - PATCH operations
  async update(table: string, data: Record<string, any>, where: Record<string, any>): Promise<{ changes: number; success: boolean }> {
    if (!this.db) throw new Error('D1 database not configured');

    const setClause = Object.keys(data).map(k => `${k} = ?`).join(',');
    const whereClause = Object.keys(where).map(k => `${k} = ?`).join(' AND ');

    const sql = `UPDATE ${table} SET ${setClause} WHERE ${whereClause}`;
    const params = [...Object.values(data), ...Object.values(where)];

    try {
      const result = await this.db.prepare(sql).bind(...params).run();

      ProxyLogger.info('Database update executed', {
        table,
        changes: result.meta?.changes,
        success: result.success
      });

      return {
        changes: result.meta?.changes || 0,
        success: result.success !== false
      };
    } catch (error) {
      ProxyLogger.error('Database update error', {
        table,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  // Delete - DELETE operations
  async delete(table: string, where: Record<string, any>): Promise<{ deleted: number; success: boolean }> {
    if (!this.db) throw new Error('D1 database not configured');

    const whereClause = Object.keys(where).map(k => `${k} = ?`).join(' AND ');
    const sql = `DELETE FROM ${table} WHERE ${whereClause}`;
    const params = Object.values(where);

    try {
      const result = await this.db.prepare(sql).bind(...params).run();

      ProxyLogger.info('Database delete executed', {
        table,
        deleted: result.meta?.changes,
        success: result.success
      });

      return {
        deleted: result.meta?.changes || 0,
        success: result.success !== false
      };
    } catch (error) {
      ProxyLogger.error('Database delete error', {
        table,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  // Batch Execute - for schema creation, migrations, etc.
  async exec(sql: string): Promise<{ success: boolean; duration: number }> {
    if (!this.db) throw new Error('D1 database not configured');

    const start = Date.now();

    try {
      const result = await this.db.exec(sql);
      const duration = Date.now() - start;

      ProxyLogger.info('Database exec executed', {
        duration,
        success: result.success
      });

      return {
        success: result.success !== false,
        duration
      };
    } catch (error) {
      const duration = Date.now() - start;
      ProxyLogger.error('Database exec error', {
        error: error instanceof Error ? error.message : 'Unknown error',
        duration
      });
      throw error;
    }
  }

  // Transaction wrapper
  async transaction<T>(fn: (db: DatabaseService) => Promise<T>): Promise<T> {
    if (!this.db) throw new Error('D1 database not configured');

    try {
      await this.db.exec('BEGIN TRANSACTION');
      const result = await fn(this);
      await this.db.exec('COMMIT');
      return result;
    } catch (error) {
      await this.db.exec('ROLLBACK').catch(() => {});
      throw error;
    }
  }
}

// Enhanced logging utility
class ProxyLogger {
  static log(level: 'info' | 'warn' | 'error', message: string, data?: any) {
    const timestamp = new Date().toISOString();
    const logEntry = {
      timestamp,
      level,
      message,
      ...(data && { data })
    };
    console.log(JSON.stringify(logEntry));
  }

  static info(message: string, data?: any) {
    this.log('info', message, data);
  }

  static warn(message: string, data?: any) {
    this.log('warn', message, data);
  }

  static error(message: string, data?: any) {
    this.log('error', message, data);
  }
}

// Rate limiting utility
class RateLimiter {
  constructor(private kv: KVNamespace, private limit: number, private window: number) {}

  async isAllowed(clientId: string): Promise<{ allowed: boolean; remaining: number; resetTime: number }> {
    const key = `rate_limit:${clientId}`;
    const now = Date.now();
    const windowStart = Math.floor(now / this.window) * this.window;
    const windowKey = `${key}:${windowStart}`;

    try {
      const current = await this.kv.get(windowKey);
      const count = current ? parseInt(current) : 0;

      if (count >= this.limit) {
        return {
          allowed: false,
          remaining: 0,
          resetTime: windowStart + this.window
        };
      }

      // Increment counter
      await this.kv.put(windowKey, (count + 1).toString(), {
        expirationTtl: Math.ceil(this.window / 1000) + 10 // TTL in seconds + buffer
      });

      return {
        allowed: true,
        remaining: this.limit - count - 1,
        resetTime: windowStart + this.window
      };
    } catch (error) {
      ProxyLogger.error('Rate limiting error', { error: error.message, clientId });
      // Fail open - allow request if rate limiting fails
      return { allowed: true, remaining: this.limit - 1, resetTime: windowStart + this.window };
    }
  }
}

// Performance monitoring
class PerformanceMonitor {
  static async track<T>(operation: string, fn: () => Promise<T>): Promise<T> {
    const start = Date.now();
    try {
      const result = await fn();
      const duration = Date.now() - start;
      ProxyLogger.info('Operation completed', { operation, duration, status: 'success' });
      return result;
    } catch (error) {
      const duration = Date.now() - start;
      ProxyLogger.error('Operation failed', {
        operation,
        duration,
        status: 'error',
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }
}

// IP Whitelist utility (supports both IPv4 and IPv6)
class IPWhitelist {
  private allowedIPs: Set<string> = new Set();
  private allowedIPv4CIDRs: Array<{ network: string; mask: number }> = [];
  private allowedIPv6CIDRs: Array<{ network: string; mask: number }> = [];

  constructor(allowedIPsString?: string) {
    if (!allowedIPsString) return;

    const ips = allowedIPsString.split(',').map(ip => ip.trim()).filter(ip => ip);

    for (const ip of ips) {
      if (ip.includes('/')) {
        // CIDR notation
        this.addCIDR(ip);
      } else {
        // Individual IP
        this.allowedIPs.add(ip);
      }
    }
  }

  private isIPv6(ip: string): boolean {
    return ip.includes(':');
  }

  private addCIDR(cidr: string): void {
    const [network, maskStr] = cidr.split('/');
    const mask = parseInt(maskStr, 10);

    if (this.isIPv6(network)) {
      // IPv6 CIDR
      if (isNaN(mask) || mask < 0 || mask > 128) {
        ProxyLogger.warn('Invalid IPv6 CIDR notation', { cidr });
        return;
      }
      this.allowedIPv6CIDRs.push({ network, mask });
    } else {
      // IPv4 CIDR
      if (isNaN(mask) || mask < 0 || mask > 32) {
        ProxyLogger.warn('Invalid IPv4 CIDR notation', { cidr });
        return;
      }
      this.allowedIPv4CIDRs.push({ network, mask });
    }
  }

  private ipv4ToNumber(ip: string): number {
    const parts = ip.split('.').map(p => parseInt(p, 10));
    if (parts.length !== 4 || parts.some(p => isNaN(p) || p < 0 || p > 255)) {
      return -1;
    }
    return (parts[0] << 24) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
  }

  private ipv6ToNumber(ip: string): bigint | null {
    try {
      // Expand IPv6 address
      const expanded = this.expandIPv6(ip);
      if (!expanded) return null;

      const parts = expanded.split(':');
      if (parts.length !== 8) return null;

      let result = 0n;
      for (const part of parts) {
        result = (result << 16n) | BigInt(parseInt(part, 16));
      }
      return result;
    } catch (e) {
      return null;
    }
  }

  private expandIPv6(ip: string): string | null {
    try {
      if (ip.includes('::')) {
        const [before, after] = ip.split('::');
        const beforeParts = before ? before.split(':') : [];
        const afterParts = after ? after.split(':') : [];
        const missing = 8 - beforeParts.length - afterParts.length;

        const expanded = [
          ...beforeParts,
          ...Array(missing).fill('0'),
          ...afterParts
        ];

        return expanded.map(p => p.padStart(4, '0')).join(':');
      }
      return ip;
    } catch (e) {
      return null;
    }
  }

  isAllowed(ip: string): boolean {
    // Check exact match
    if (this.allowedIPs.has(ip)) {
      return true;
    }

    if (this.isIPv6(ip)) {
      // IPv6 validation
      const ipNum = this.ipv6ToNumber(ip);
      if (ipNum === null) {
        ProxyLogger.warn('Invalid IPv6 address', { ip });
        return false;
      }

      for (const cidr of this.allowedIPv6CIDRs) {
        const networkNum = this.ipv6ToNumber(cidr.network);
        if (networkNum === null) continue;

        // CIDR match for IPv6
        const maskBits = 128n - BigInt(cidr.mask);
        if ((ipNum >> maskBits) === (networkNum >> maskBits)) {
          return true;
        }
      }
    } else {
      // IPv4 validation
      const ipNum = this.ipv4ToNumber(ip);
      if (ipNum === -1) {
        ProxyLogger.warn('Invalid IPv4 address', { ip });
        return false;
      }

      for (const cidr of this.allowedIPv4CIDRs) {
        const networkNum = this.ipv4ToNumber(cidr.network);
        if (networkNum === -1) continue;

        const mask = (0xffffffff << (32 - cidr.mask)) >>> 0;
        if ((ipNum & mask) === (networkNum & mask)) {
          return true;
        }
      }
    }

    return false;
  }

  addIP(ip: string): void {
    if (ip.includes('/')) {
      this.addCIDR(ip);
    } else {
      this.allowedIPs.add(ip);
    }
  }
}

const app = new Hono<{ Bindings: Env }>();

// Enhanced middleware stack
app.use('*', logger());
app.use('*', poweredBy());

// IP Whitelist middleware (optional, disabled by default)
// To enable: set ENABLE_IP_WHITELIST=true and ALLOWED_IPS in wrangler.toml
// Bearer token authentication can bypass IP whitelist
app.use('*', async (c, next) => {
  const enableWhitelist = c.env.ENABLE_IP_WHITELIST === 'true';

  if (enableWhitelist) {
    const clientIp = c.req.header('CF-Connecting-IP') || c.req.header('X-Forwarded-For') || 'unknown';
    const allowedIPsString = c.env.ALLOWED_IPS;

    if (allowedIPsString) {
      const whitelist = new IPWhitelist(allowedIPsString);

      // Extract main IP if multiple are present (X-Forwarded-For can have multiple)
      const mainIp = clientIp.split(',')[0].trim();

      // Check if IP is whitelisted
      const ipAllowed = whitelist.isAllowed(mainIp);

      // Check if bearer token is provided (can bypass IP whitelist)
      const bearerToken = c.req.header('Authorization')?.replace('Bearer ', '');
      const apiKey = c.env.PROXY_API_KEY;
      const tokenValid = bearerToken && apiKey && bearerToken === apiKey;

      // Allow if: IP is whitelisted OR valid bearer token provided
      if (!ipAllowed && !tokenValid) {
        ProxyLogger.warn('Access denied - IP not whitelisted and no valid bearer token', {
          clientIp: mainIp,
          path: c.req.path,
          method: c.req.method,
          hasBearerToken: !!bearerToken
        });
        return c.json(
          {
            error: 'Access denied',
            message: 'Your IP address is not authorized to access this service. Provide a valid bearer token to bypass IP whitelist.',
            yourIp: mainIp,
            allowedIps: allowedIPsString,
            debug: 'Update wrangler.jsonc ALLOWED_IPS to include your IP, or provide Authorization: Bearer YOUR_API_KEY header'
          },
          403
        );
      }

      if (ipAllowed) {
        // Set flag so API key middleware knows IP was whitelisted
        c.set('ipWhitelisted', true);
        ProxyLogger.info('IP whitelist check passed', {
          clientIp: mainIp,
          path: c.req.path
        });
      } else if (tokenValid) {
        ProxyLogger.info('Bearer token authenticated - IP whitelist bypassed', {
          clientIp: mainIp,
          path: c.req.path
        });
      }
    }
  }

  await next();
});

// Enhanced CORS middleware
app.use('*', cors({
  origin: (origin, c) => {
    const allowedOrigins = c.env.ALLOWED_ORIGINS?.split(',') || ['*'];
    return allowedOrigins.includes('*') || allowedOrigins.includes(origin || '');
  },
  allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
  allowHeaders: ['Content-Type', 'Authorization', 'X-API-Key', 'Cookie'],
}));

// Request logging middleware
app.use('*', async (c, next) => {
  const start = Date.now();
  const clientIp = c.req.header('CF-Connecting-IP') || c.req.header('X-Forwarded-For') || 'unknown';
  const userAgent = c.req.header('User-Agent') || 'unknown';

  ProxyLogger.info('Incoming request', {
    method: c.req.method,
    path: c.req.path,
    clientIp,
    userAgent
  });

  await next();

  const duration = Date.now() - start;
  ProxyLogger.info('Request completed', {
    method: c.req.method,
    path: c.req.path,
    status: c.res.status,
    duration,
    clientIp
  });
});

// API Key authentication middleware (optional)
// Skip if IP is whitelisted, otherwise require X-API-Key or Authorization: Bearer token
app.use('/api/*', async (c, next) => {
  // If IP is whitelisted, skip API key check
  const ipWhitelisted = c.get('ipWhitelisted');

  if (ipWhitelisted) {
    ProxyLogger.info('API access allowed - IP whitelisted', {
      path: c.req.path,
      clientIp: c.req.header('CF-Connecting-IP')
    });
    await next();
    return;
  }

  const apiKey = c.env.PROXY_API_KEY;

  if (apiKey) {
    // Check X-API-Key header first
    const xApiKey = c.req.header('X-API-Key');
    // Check Authorization Bearer token
    const bearerToken = c.req.header('Authorization')?.replace('Bearer ', '');

    const providedKey = xApiKey || bearerToken;

    if (!providedKey || providedKey !== apiKey) {
      ProxyLogger.warn('Unauthorized API access attempt', {
        providedKey: providedKey ? '***masked***' : 'none',
        path: c.req.path,
        clientIp: c.req.header('CF-Connecting-IP')
      });
      return c.json({ error: 'Invalid API key. Use X-API-Key header or Authorization: Bearer token' }, 401);
    }
  }

  await next();
});

// Rate limiting middleware
app.use('/api/*', async (c, next) => {
  const rateLimiter = c.env.RATE_LIMITER;

  if (rateLimiter) {
    const limit = parseInt(c.env.RATE_LIMIT_REQUESTS || '100');
    const window = parseInt(c.env.RATE_LIMIT_WINDOW || '3600000'); // 1 hour in ms

    const limiter = new RateLimiter(rateLimiter, limit, window);
    const clientId = c.req.header('CF-Connecting-IP') || 'anonymous';

    const result = await limiter.isAllowed(clientId);

    // Add rate limit headers
    c.res.headers.set('X-RateLimit-Limit', limit.toString());
    c.res.headers.set('X-RateLimit-Remaining', result.remaining.toString());
    c.res.headers.set('X-RateLimit-Reset', result.resetTime.toString());

    if (!result.allowed) {
      ProxyLogger.warn('Rate limit exceeded', { clientId, path: c.req.path });
      return c.json({
        error: 'Rate limit exceeded',
        limit,
        resetTime: result.resetTime
      }, 429);
    }
  }

  await next();
});

// Enhanced health check with diagnostics
app.get('/health', async (c) => {
  const timestamp = new Date().toISOString();
  const environment = c.env.ENVIRONMENT || 'unknown';

  try {
    const health = {
      status: 'healthy',
      timestamp,
      service: 'claude-api-proxy-kb-automation',
      environment,
      version: '3.0.0',
      features: {
        rateLimit: !!c.env.RATE_LIMITER,
        caching: !!c.env.CACHE_STORE,
        authentication: !!c.env.PROXY_API_KEY,
        claudeAuth: !!(getSessionToken(c.env) && c.env.CLAUDE_ORG_ID),
        kbAutomation: true,
        kbCatalog: !!c.env.CATALOG_STORE,
        fullCRUD: true,
        appendOperations: true,
        aiAutomation: true,
        batchOperations: true,
        versionControl: true
      },
      uptime: Date.now() // Simple uptime tracking
    };

    // Optional deep health check
    const deep = c.req.query('deep');
    if (deep === 'true') {
      // Test Claude API connectivity
      try {
        await PerformanceMonitor.track('health-check-claude', async () => {
          const testResponse = await fetch('https://claude.ai/api/bootstrap', {
            method: 'HEAD',
            headers: {
              'User-Agent': 'Claude-Proxy-Health-Check/2.0.0'
            }
          });
          return testResponse.ok;
        });
        health.external = { claude: 'accessible' };
      } catch (error) {
        health.external = { claude: 'unreachable' };
        health.status = 'degraded';
      }
    }

    return c.json(health);
  } catch (error) {
    ProxyLogger.error('Health check failed', { error: error.message });
    return c.json({
      status: 'unhealthy',
      timestamp,
      error: error instanceof Error ? error.message : 'Unknown error'
    }, 500);
  }
});

// OAuth routes
app.get('/authorize', async (c) => {
  const baseUrl = new URL(c.req.url).origin;
  const oauth = new OAuthHandler(c.env, baseUrl);
  return oauth.authorize(c);
});

app.get('/callback', async (c) => {
  const baseUrl = new URL(c.req.url).origin;
  const oauth = new OAuthHandler(c.env, baseUrl);
  return oauth.callback(c);
});

app.get('/logout', async (c) => {
  const baseUrl = new URL(c.req.url).origin;
  const oauth = new OAuthHandler(c.env, baseUrl);
  return oauth.logout(c);
});

// MCP SSE endpoint for claude.ai (supports both GET and POST) - OAuth protected
app.get('/sse', async (c) => {
  const baseUrl = new URL(c.req.url).origin;
  const oauth = new OAuthHandler(c.env, baseUrl);

  // Verify OAuth session
  const session = await oauth.verifySession(c);
  if (!session.authenticated) {
    return c.json({
      error: "Authentication required",
      message: "Please authenticate via GitHub OAuth",
      authorize_url: `${baseUrl}/authorize`
    }, 401);
  }

  return handleSSE(c);
});

app.post('/sse', async (c) => {
  const baseUrl = new URL(c.req.url).origin;
  const oauth = new OAuthHandler(c.env, baseUrl);

  // Verify OAuth session
  const session = await oauth.verifySession(c);
  if (!session.authenticated) {
    return c.json({
      error: "Authentication required",
      message: "Please authenticate via GitHub OAuth",
      authorize_url: `${baseUrl}/authorize`
    }, 401);
  }

  return handleSSE(c);
});

// Enhanced analytics endpoint
app.get('/analytics', async (c) => {
  const apiKey = c.env.PROXY_API_KEY;
  const providedKey = c.req.header('X-API-Key');

  if (apiKey && providedKey !== apiKey) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  try {
    const analytics = {
      timestamp: new Date().toISOString(),
      service: 'claude-api-proxy-kb-automation',
      environment: c.env.ENVIRONMENT || 'unknown',
      version: '3.0.0',
      features: {
        totalEndpoints: 30, // Proxy + KB Automation endpoints
        claudeProxy: true,
        kbAutomation: true,
        kbCatalog: true,
        versionControl: true,
        batchOperations: true,
        appendOperations: true,
        enhancementsActive: true,
        monitoring: true,
        caching: !!c.env.CACHE_STORE,
        rateLimit: !!c.env.RATE_LIMITER,
        authentication: !!c.env.PROXY_API_KEY
      },
      endpoints: {
        proxy: 18,
        kbAutomation: 12,
        total: 30
      }
    };

    return c.json(analytics);
  } catch (error) {
    ProxyLogger.error('Analytics retrieval failed', { error: error.message });
    return c.json({ error: 'Analytics unavailable' }, 500);
  }
});

// Home page with documentation
app.get('/', (c) => {
  const orgId = c.env.CLAUDE_ORG_ID || 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';
  const baseUrl = new URL(c.req.url).origin;

  return c.html(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Claude API Proxy + KB Automation v3.0.0</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 1200px; margin: 0 auto; padding: 20px; line-height: 1.6; color: #333; }
        h1 { color: #0066cc; border-bottom: 3px solid #0066cc; padding-bottom: 10px; }
        h2 { color: #0066cc; margin-top: 30px; }
        .section { margin: 20px 0; padding: 15px; background: #f5f5f5; border-left: 4px solid #0066cc; }
        code { background: #f0f0f0; padding: 2px 6px; border-radius: 3px; font-family: monospace; }
        .endpoint { background: white; padding: 10px; margin: 5px 0; border: 1px solid #ddd; border-radius: 4px; }
        .method { display: inline-block; width: 60px; padding: 2px 8px; border-radius: 3px; font-weight: bold; color: white; font-size: 12px; }
        .get { background: #61affe; }
        .post { background: #49cc90; }
        .patch { background: #fca130; }
        .delete { background: #f93e3e; }
        .url { color: #666; font-family: monospace; margin-left: 10px; }
        .tabs { display: flex; gap: 0; margin: 20px 0; border-bottom: 2px solid #ddd; }
        .tab { padding: 10px 20px; cursor: pointer; border-bottom: 3px solid transparent; }
        .tab.active { border-bottom-color: #0066cc; color: #0066cc; font-weight: bold; }
        .tab-content { display: none; }
        .tab-content.active { display: block; }
        .feature-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin: 20px 0; }
        .feature-box { padding: 15px; background: white; border: 1px solid #ddd; border-radius: 4px; }
        .feature-box h3 { margin-top: 0; color: #0066cc; }
        ul { padding-left: 20px; }
        li { margin: 8px 0; }
        .highlight { background: #fff3cd; padding: 2px 4px; }
      </style>
    </head>
    <body>
      <h1>🚀 Claude API Proxy + KB Automation</h1>
      <div class="section">
        <strong>Version:</strong> 3.0.0 |
        <strong>Status:</strong> Production Ready |
        <strong>Total Endpoints:</strong> 30+ |
        <strong>Organization ID:</strong> <code>${orgId}</code>
      </div>

      <h2>📚 What's New (v3.0.0)</h2>
      <div class="section">
        <p>This worker now combines <span class="highlight">Claude API Proxy</span> + <span class="highlight">KB Automation System</span> + <span class="highlight">Multi-Servicer Legal Case Management</span> in a single unified service.</p>
        <ul>
          <li><strong>KB Document Management:</strong> Upload, append, update, and delete KB documents</li>
          <li><strong>APPEND Operations:</strong> Add content to existing documents without creating duplicates (prevents KB bloat)</li>
          <li><strong>Section-based Editing:</strong> Append and update markdown sections individually</li>
          <li><strong>Catalog System:</strong> Index, search, and organize documents with metadata</li>
          <li><strong>Bulk Operations:</strong> Categorize and tag multiple documents at once</li>
          <li><strong>Version Control:</strong> Create snapshots and rollback to previous versions</li>
          <li><strong>Servicer Management:</strong> Track legal defendants with liability percentages and violations</li>
          <li><strong>Property Management:</strong> Manage properties in litigation with county/address tracking</li>
          <li><strong>Timeline Events:</strong> Link case events to servicers and properties with legal significance</li>
          <li><strong>Case Strategy:</strong> Track settlement values and litigation strength by servicer</li>
          <li><strong>Complete API Reference:</strong> <code>GET /instructions</code> returns full API documentation</li>
        </ul>
      </div>

      <h2>🔗 Quick Links</h2>
      <div class="section">
        <ul>
          <li><a href="${baseUrl}/health"><code>GET /health</code></a> - Health check with feature status</li>
          <li><a href="${baseUrl}/endpoints"><code>GET /endpoints</code></a> - Complete endpoint discovery</li>
          <li><a href="${baseUrl}/instructions"><code>GET /instructions</code></a> - KB Automation API reference</li>
          <li><a href="${baseUrl}/analytics"><code>GET /analytics</code></a> - System analytics (requires API key)</li>
        </ul>
      </div>

      <div class="tabs">
        <div class="tab active" onclick="switchTab(event, 'kb')">📁 KB Automation</div>
        <div class="tab" onclick="switchTab(event, 'proxy')">🔄 Claude Proxy</div>
        <div class="tab" onclick="switchTab(event, 'examples')">💡 Examples</div>
      </div>

      <div id="kb" class="tab-content active">
        <h2>KB Automation Endpoints</h2>

        <h3>📄 Document Operations</h3>
        <div class="endpoint">
          <span class="method post">POST</span>
          <span class="url">/kb/docs</span>
          <p>Upload a new document</p>
        </div>
        <div class="endpoint">
          <span class="method get">GET</span>
          <span class="url">/kb/docs?limit=10&offset=0&sort=created_at</span>
          <p>List documents with filtering and pagination</p>
        </div>
        <div class="endpoint">
          <span class="method get">GET</span>
          <span class="url">/kb/docs/find?name=document.md&exact=false</span>
          <p>Find document by name</p>
        </div>
        <div class="endpoint">
          <span class="method post">POST</span>
          <span class="url">/kb/docs/append</span>
          <p><strong>KEY FEATURE:</strong> Append content to existing document (no file bloat)</p>
        </div>
        <div class="endpoint">
          <span class="method post">POST</span>
          <span class="url">/kb/docs/append-section</span>
          <p>Append a markdown section to document</p>
        </div>
        <div class="endpoint">
          <span class="method patch">PATCH</span>
          <span class="url">/kb/docs/:uuid/section</span>
          <p>Update a specific markdown section</p>
        </div>
        <div class="endpoint">
          <span class="method patch">PATCH</span>
          <span class="url">/kb/docs/:uuid</span>
          <p>Update document metadata (tags, status, category)</p>
        </div>
        <div class="endpoint">
          <span class="method delete">DELETE</span>
          <span class="url">/kb/docs/:uuid?soft=true</span>
          <p>Delete document (soft or hard delete)</p>
        </div>

        <h3>📊 Catalog & Organization</h3>
        <div class="endpoint">
          <span class="method get">GET</span>
          <span class="url">/kb/catalog</span>
          <p>Get complete KB catalog</p>
        </div>
        <div class="endpoint">
          <span class="method get">GET</span>
          <span class="url">/kb/catalog/stats</span>
          <p>Get catalog statistics (documents, size, categories)</p>
        </div>
        <div class="endpoint">
          <span class="method post">POST</span>
          <span class="url">/kb/catalog/categorize</span>
          <p>Bulk categorize multiple documents</p>
        </div>
        <div class="endpoint">
          <span class="method post">POST</span>
          <span class="url">/kb/catalog/tag</span>
          <p>Bulk tag multiple documents</p>
        </div>

        <h3>🔄 Version Control</h3>
        <div class="endpoint">
          <span class="method post">POST</span>
          <span class="url">/kb/version</span>
          <p>Create version snapshot with label</p>
        </div>
        <div class="endpoint">
          <span class="method get">GET</span>
          <span class="url">/kb/version/:uuid</span>
          <p>List all versions of a document</p>
        </div>

        <h3>⚡ Batch Operations</h3>
        <div class="endpoint">
          <span class="method post">POST</span>
          <span class="url">/kb/batch-append</span>
          <p>Perform multiple append operations in one request</p>
        </div>
      </div>

      <div id="proxy" class="tab-content">
        <h2>Claude API Proxy Endpoints</h2>
        <p>All standard Claude API endpoints are proxied with authentication, caching, and rate limiting:</p>

        <h3>Organizations & Projects</h3>
        <ul>
          <li><code>GET /api/organizations/{org_id}/projects</code></li>
          <li><code>GET /api/organizations/{org_id}/projects/count</code></li>
          <li><code>GET /api/organizations/{org_id}/projects/{project_id}</code></li>
          <li><code>POST /api/organizations/{org_id}/projects</code></li>
        </ul>

        <h3>Knowledge Base</h3>
        <ul>
          <li><code>GET /api/organizations/{org_id}/projects/{project_id}/docs</code></li>
          <li><code>GET /api/organizations/{org_id}/projects/{project_id}/kb/stats</code></li>
          <li><code>POST /api/organizations/{org_id}/projects/{project_id}/kb/resync</code></li>
        </ul>

        <h3>Advanced Features</h3>
        <ul>
          <li><code>POST /bulk</code> - Batch process multiple API calls</li>
          <li><code>POST /network/multi-api</code> - Orchestrate Claude, Cloudflare, and external APIs</li>
          <li><code>POST /webhooks/{service}</code> - Receive webhooks from GitHub, Cloudflare, etc.</li>
          <li><code>GET /network/utils/{action}</code> - Network utilities (dns-lookup, ping, trace-route)</li>
        </ul>
      </div>

      <div id="examples" class="tab-content">
        <h2>Usage Examples</h2>

        <h3>📝 Upload a Document</h3>
        <pre><code>curl -X POST ${baseUrl}/kb/docs \\
  -H "Content-Type: application/json" \\
  -d '{
    "file_name": "analysis.md",
    "content": "# Analysis\\n\\nInitial findings...",
    "tags": ["analysis", "session_1"],
    "status": "active",
    "category": "foreclosure"
  }'</code></pre>

        <h3>📎 Append to Document (NO BLOAT!)</h3>
        <pre><code>curl -X POST ${baseUrl}/kb/docs/append \\
  -H "Content-Type: application/json" \\
  -d '{
    "doc_uuid": "550e8400-e29b-41d4-a716-446655440000",
    "content": "## Session 2 - New Findings\\n\\nMore analysis..."
  }'</code></pre>

        <h3>📊 Get Catalog Stats</h3>
        <pre><code>curl ${baseUrl}/kb/catalog/stats | jq .</code></pre>

        <h3>🐍 Python Client Usage</h3>
        <pre><code>from enhanced_kb_automation import KBAutomation

kb = KBAutomation(project_id="019a78c7-267f-7763-8310-fb6af89e80d3")

# Upload
doc = kb.upload_document(
    file_name="analysis.md",
    content="# Analysis\\n\\nContent...",
    tags=["analysis"]
)

# Append
kb.append_to_document(doc['uuid'], "## Session 2\\n...")

# Get stats
stats = kb.get_catalog_stats()</code></pre>
      </div>

      <h2>📖 Documentation</h2>
      <div class="section">
        <ul>
          <li><a href="${baseUrl}/instructions"><strong>Complete API Reference</strong></a> - All endpoints with parameters and examples</li>
          <li><strong>Installation Guide</strong> - <code>KB_AUTOMATION_INSTALLATION_GUIDE.md</code> in project</li>
          <li><strong>API Reference Doc</strong> - <code>KB_AUTOMATION_API_REFERENCE.md</code> in project</li>
          <li><strong>Example Workflow</strong> - <code>foreclosure_workflow_v3.py</code> in project</li>
        </ul>
      </div>

      <h2>⚙️ Configuration</h2>
      <div class="section">
        <p>Set these environment variables in <code>wrangler.jsonc</code>:</p>
        <ul>
          <li><code>CLAUDE_SESSION_TOKEN</code> - Your Claude session token</li>
          <li><code>CLAUDE_ORG_ID</code> - Your Claude organization ID</li>
          <li><code>ENVIRONMENT</code> - Set to "production"</li>
          <li><code>CATALOG_STORE</code> - (Optional) KV namespace for catalog storage</li>
        </ul>
      </div>

      <h2>✨ Features</h2>
      <div class="feature-grid">
        <div class="feature-box">
          <h3>🔐 Secure Proxy</h3>
          <p>Authenticated Claude API proxy with rate limiting, caching, and IP whitelisting</p>
        </div>
        <div class="feature-box">
          <h3>📁 KB Management</h3>
          <p>Full CRUD operations for knowledge base documents with metadata</p>
        </div>
        <div class="feature-box">
          <h3>🔄 APPEND Pattern</h3>
          <p>Add content to existing documents without creating duplicates - prevents KB bloat</p>
        </div>
        <div class="feature-box">
          <h3>🏷️ Organization</h3>
          <p>Categorize and tag documents for easy discovery and management</p>
        </div>
        <div class="feature-box">
          <h3>📸 Versioning</h3>
          <p>Create snapshots and rollback to previous document versions</p>
        </div>
        <div class="feature-box">
          <h3>⚡ Batch Ops</h3>
          <p>Process multiple documents and operations efficiently in one request</p>
        </div>
      </div>

      <hr style="margin: 30px 0;">
      <footer style="color: #666; font-size: 12px;">
        <p>Claude API Proxy + KB Automation v3.0.0 | Powered by Hono + Cloudflare Workers</p>
        <p><a href="${baseUrl}/health">Health Status</a> | <a href="${baseUrl}/analytics">Analytics</a> | <a href="${baseUrl}/endpoints">Endpoints</a> | <a href="${baseUrl}/instructions">API Docs</a></p>
      </footer>

      <script>
        function switchTab(evt, tabName) {
          const contents = document.getElementsByClassName('tab-content');
          for (let i = 0; i < contents.length; i++) {
            contents[i].classList.remove('active');
          }
          const tabs = document.getElementsByClassName('tab');
          for (let i = 0; i < tabs.length; i++) {
            tabs[i].classList.remove('active');
          }
          document.getElementById(tabName).classList.add('active');
          evt.currentTarget.classList.add('active');
        }
      </script>
    </body>
    </html>
  `);
});

// Enhanced caching utility
class CacheManager {
  constructor(private kv: KVNamespace) {}

  private getCacheKey(method: string, path: string, query: string): string {
    return `cache:${method}:${path}:${btoa(query)}`;
  }

  async get(method: string, path: string, query: string): Promise<any | null> {
    if (method !== 'GET') return null; // Only cache GET requests

    try {
      const key = this.getCacheKey(method, path, query);
      const cached = await this.kv.get(key, 'json');

      if (cached && cached.expires > Date.now()) {
        ProxyLogger.info('Cache hit', { path, key });
        return cached.data;
      }

      if (cached) {
        // Expired cache entry
        await this.kv.delete(key);
      }

      return null;
    } catch (error) {
      ProxyLogger.error('Cache retrieval error', { error: error.message });
      return null;
    }
  }

  async set(method: string, path: string, query: string, data: any, ttlSeconds: number = 300): Promise<void> {
    if (method !== 'GET') return; // Only cache GET requests

    try {
      const key = this.getCacheKey(method, path, query);
      const cacheEntry = {
        data,
        expires: Date.now() + (ttlSeconds * 1000),
        cached_at: new Date().toISOString()
      };

      await this.kv.put(key, JSON.stringify(cacheEntry), {
        expirationTtl: ttlSeconds + 60 // KV TTL with buffer
      });

      ProxyLogger.info('Cache set', { path, key, ttlSeconds });
    } catch (error) {
      ProxyLogger.error('Cache storage error', { error: error.message });
    }
  }

  getCacheTTL(path: string): number {
    // Customize cache TTL based on endpoint
    if (path.includes('/projects/count')) return 300; // 5 minutes
    if (path.includes('/projects') && !path.includes('/docs')) return 180; // 3 minutes
    if (path.includes('/docs')) return 60; // 1 minute
    if (path.includes('/organizations')) return 600; // 10 minutes
    return 120; // 2 minutes default
  }
}

// File download endpoint - handles Claude conversation file downloads
// Proxies requests to: /api/organizations/{org_id}/conversations/{conversation_id}/wiggle/download-file?path=...
app.get('/api/organizations/:orgId/conversations/:conversationId/wiggle/download-file', async (c) => {
  const requestId = crypto.randomUUID();
  const startTime = Date.now();

  try {
    const orgId = c.req.param('orgId');
    const conversationId = c.req.param('conversationId');
    const filePath = c.req.query('path');

    if (!filePath) {
      ProxyLogger.warn('File download - missing path parameter', {
        requestId,
        orgId,
        conversationId
      });
      return c.json(
        {
          error: 'Bad request',
          message: 'path query parameter is required'
        },
        400
      );
    }

    // Construct the Claude.ai URL
    const claudeUrl = `https://claude.ai/api/organizations/${orgId}/conversations/${conversationId}/wiggle/download-file?path=${encodeURIComponent(filePath)}`;

    ProxyLogger.info('File download request', {
      requestId,
      orgId,
      conversationId,
      filePath,
      claudeUrl
    });

    // Proxy the request to Claude.ai
    const response = await fetch(claudeUrl, {
      method: 'GET',
      headers: {
        'Accept': '*/*',
        'User-Agent': c.req.header('User-Agent') || 'Claude-Proxy/3.0.0',
        'Cookie': c.req.header('Cookie') || '',
      },
      timeout: 30000
    });

    // Check if the download was successful
    if (!response.ok) {
      ProxyLogger.error('File download failed from Claude.ai', {
        requestId,
        status: response.status,
        statusText: response.statusText,
        filePath
      });

      return c.json(
        {
          error: 'File download failed',
          message: `Claude.ai returned ${response.status}: ${response.statusText}`,
          requestId
        },
        response.status
      );
    }

    // Get the file content
    const fileBuffer = await response.arrayBuffer();
    const fileSize = fileBuffer.byteLength;

    // Extract filename from path or use default
    const filename = filePath.split('/').pop() || 'download';

    // Log successful download
    ProxyLogger.info('File download successful', {
      requestId,
      orgId,
      conversationId,
      filePath,
      fileSize,
      filename,
      duration: Date.now() - startTime
    });

    // Return the file with proper headers
    return new Response(fileBuffer, {
      status: 200,
      headers: {
        'Content-Type': response.headers.get('Content-Type') || 'application/octet-stream',
        'Content-Length': fileSize.toString(),
        'Content-Disposition': `attachment; filename*=utf-8''${encodeURIComponent(filename)}`,
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache',
        'Expires': '0',
        'X-Request-ID': requestId,
        'X-File-Size': fileSize.toString(),
        'X-Proxy-Time': (Date.now() - startTime).toString()
      }
    });

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';

    ProxyLogger.error('File download error', {
      requestId,
      error: errorMessage,
      duration: Date.now() - startTime
    });

    return c.json(
      {
        error: 'Server error',
        message: errorMessage,
        requestId
      },
      500
    );
  }
});

// KB Stats endpoint for task verification and self-checks
// GET /api/organizations/{org_id}/projects/{project_id}/kb/stats
app.get('/api/organizations/:orgId/projects/:projectId/kb/stats', async (c) => {
  const requestId = crypto.randomUUID();
  const startTime = Date.now();

  try {
    const orgId = c.req.param('orgId');
    const projectId = c.req.param('projectId');
    const skipCache = c.req.query('skip_cache') === 'true';

    ProxyLogger.info('KB stats request', {
      requestId,
      orgId,
      projectId,
      skipCache
    });

    // Check cache first (unless explicitly bypassed)
    if (c.env.CACHE_STORE && !skipCache) {
      const cache = new CacheManager(c.env.CACHE_STORE);
      const cached = await cache.get('GET', `/api/organizations/${orgId}/projects/${projectId}/kb/stats`, '');

      if (cached) {
        ProxyLogger.info('KB stats served from cache', { requestId, orgId, projectId });
        return c.json({
          ...cached,
          _meta: {
            ...cached._meta,
            cached: true,
            requestId
          }
        });
      }
    }

    // Construct Claude.ai URL
    const claudeUrl = `https://claude.ai/api/organizations/${orgId}/projects/${projectId}/kb/stats`;

    // Prepare headers
    const headers = new Headers();
    headers.set('Accept', 'application/json');
    headers.set('User-Agent', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Claude/1.0.0');

    // Add authentication if available
    const sessionToken = getSessionToken(c.env);
    if (c.req.header('Cookie')) {
      headers.set('Cookie', c.req.header('Cookie'));
    } else if (sessionToken && c.env.CLAUDE_ORG_ID) {
      const cookieParts = [
        `sessionKey=${sessionToken}`,
        `lastActiveOrg=${c.env.CLAUDE_ORG_ID}`,
        'anthropic-device-id=8c17d7c5-4d09-4201-a7ab-ff6640d46618'
      ];
      headers.set('Cookie', cookieParts.join('; '));
    }

    // Proxy the request to Claude.ai
    const response = await fetch(claudeUrl, {
      method: 'GET',
      headers,
      timeout: 30000
    });

    if (!response.ok) {
      ProxyLogger.error('KB stats request failed from Claude.ai', {
        requestId,
        status: response.status,
        statusText: response.statusText,
        orgId,
        projectId
      });

      return c.json(
        {
          error: 'KB stats retrieval failed',
          message: `Claude.ai returned ${response.status}: ${response.statusText}`,
          requestId
        },
        response.status
      );
    }

    // Parse response
    const statsData = await response.json();

    // Enhance with metadata for task verification
    const enrichedStats = {
      ...statsData,
      _meta: {
        requestId,
        retrievedAt: new Date().toISOString(),
        processingTime: Date.now() - startTime,
        cached: false
      }
    };

    // Cache the response (5 minute TTL for stats - they don't change frequently)
    if (c.env.CACHE_STORE) {
      const cache = new CacheManager(c.env.CACHE_STORE);
      await cache.set('GET', `/api/organizations/${orgId}/projects/${projectId}/kb/stats`, '', enrichedStats, 300);
      ProxyLogger.info('KB stats cached', { requestId, ttl: 300 });
    }

    // Log stats for monitoring
    ProxyLogger.info('KB stats retrieved successfully', {
      requestId,
      orgId,
      projectId,
      totalDocuments: statsData.total_documents || 0,
      totalSize: statsData.total_size || 0,
      duration: Date.now() - startTime
    });

    return c.json(enrichedStats);

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';

    ProxyLogger.error('KB stats error', {
      requestId,
      error: errorMessage,
      duration: Date.now() - startTime
    });

    return c.json(
      {
        error: 'Server error',
        message: errorMessage,
        requestId
      },
      500
    );
  }
});

// Document upload endpoint - fully leverages all Claude project document parameters
// POST /api/organizations/{org_id}/projects/{project_id}/docs
app.post('/api/organizations/:orgId/projects/:projectId/docs', async (c) => {
  const requestId = crypto.randomUUID();
  const startTime = Date.now();

  try {
    const orgId = c.req.param('orgId');
    const projectId = c.req.param('projectId');

    // Parse request body
    let payload: any;
    try {
      payload = await c.req.json();
    } catch (e) {
      ProxyLogger.warn('Document upload - invalid JSON', {
        requestId,
        orgId,
        projectId,
        error: e instanceof Error ? e.message : 'JSON parse error'
      });
      return c.json(
        {
          error: 'Bad request',
          message: 'Request body must be valid JSON'
        },
        400
      );
    }

    // Validate required parameters
    if (!payload.file_name || typeof payload.file_name !== 'string') {
      ProxyLogger.warn('Document upload - missing or invalid file_name', {
        requestId,
        orgId,
        projectId,
        received: typeof payload.file_name
      });
      return c.json(
        {
          error: 'Bad request',
          message: 'file_name is required and must be a string'
        },
        400
      );
    }

    if (!payload.content || typeof payload.content !== 'string') {
      ProxyLogger.warn('Document upload - missing or invalid content', {
        requestId,
        orgId,
        projectId,
        received: typeof payload.content
      });
      return c.json(
        {
          error: 'Bad request',
          message: 'content is required and must be a string'
        },
        400
      );
    }

    // Validate file size (~10MB limit)
    const contentSize = new Blob([payload.content]).size;
    const maxSize = 10 * 1024 * 1024; // 10MB
    if (contentSize > maxSize) {
      ProxyLogger.warn('Document upload - file too large', {
        requestId,
        orgId,
        projectId,
        fileName: payload.file_name,
        size: contentSize,
        maxSize
      });
      return c.json(
        {
          error: 'Payload too large',
          message: `File exceeds maximum size of ${maxSize / 1024 / 1024}MB (current: ${(contentSize / 1024 / 1024).toFixed(2)}MB)`
        },
        413
      );
    }

    // Validate optional enum parameters
    const validStatuses = ['draft', 'active', 'archived', 'final'];
    if (payload.status && !validStatuses.includes(payload.status)) {
      ProxyLogger.warn('Document upload - invalid status', {
        requestId,
        orgId,
        projectId,
        received: payload.status,
        valid: validStatuses
      });
      return c.json(
        {
          error: 'Bad request',
          message: `status must be one of: ${validStatuses.join(', ')}`
        },
        400
      );
    }

    const validCategories = ['general', 'kb_automation', 'foreclosure', 'legal', 'research', 'analysis', 'documentation'];
    if (payload.category && !validCategories.includes(payload.category)) {
      ProxyLogger.warn('Document upload - invalid category', {
        requestId,
        orgId,
        projectId,
        received: payload.category,
        valid: validCategories
      });
      return c.json(
        {
          error: 'Bad request',
          message: `category must be one of: ${validCategories.join(', ')}`
        },
        400
      );
    }

    const validPriorities = ['low', 'medium', 'high'];
    if (payload.priority && !validPriorities.includes(payload.priority)) {
      ProxyLogger.warn('Document upload - invalid priority', {
        requestId,
        orgId,
        projectId,
        received: payload.priority,
        valid: validPriorities
      });
      return c.json(
        {
          error: 'Bad request',
          message: `priority must be one of: ${validPriorities.join(', ')}`
        },
        400
      );
    }

    // Validate tags if provided
    if (payload.tags && !Array.isArray(payload.tags)) {
      ProxyLogger.warn('Document upload - invalid tags format', {
        requestId,
        orgId,
        projectId,
        received: typeof payload.tags
      });
      return c.json(
        {
          error: 'Bad request',
          message: 'tags must be an array of strings'
        },
        400
      );
    }

    // Validate metadata if provided
    if (payload.metadata && typeof payload.metadata !== 'object') {
      ProxyLogger.warn('Document upload - invalid metadata format', {
        requestId,
        orgId,
        projectId,
        received: typeof payload.metadata
      });
      return c.json(
        {
          error: 'Bad request',
          message: 'metadata must be an object'
        },
        400
      );
    }

    // Build the request body for Claude.ai with all parameters
    const uploadPayload = {
      file_name: payload.file_name,
      content: payload.content,
      ...(payload.tags && { tags: payload.tags }),
      ...(payload.status && { status: payload.status }),
      ...(payload.category && { category: payload.category }),
      ...(payload.priority && { priority: payload.priority }),
      ...(payload.metadata && { metadata: payload.metadata })
    };

    // Construct the Claude.ai URL
    const claudeUrl = `https://claude.ai/api/organizations/${orgId}/projects/${projectId}/docs`;

    ProxyLogger.info('Document upload request', {
      requestId,
      orgId,
      projectId,
      fileName: payload.file_name,
      contentSize,
      hasStatus: !!payload.status,
      hasCategory: !!payload.category,
      hasPriority: !!payload.priority,
      hasTags: !!payload.tags,
      hasMetadata: !!payload.metadata
    });

    // Prepare headers for Claude.ai request
    const headers = new Headers();
    headers.set('Content-Type', 'application/json');
    headers.set('Accept', 'application/json');
    headers.set('User-Agent', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Claude/1.0.0 Chrome/128.0.6613.137 Electron/32.0.1 Safari/537.36');

    // Add authentication headers if available
    if (c.req.header('Cookie')) {
      headers.set('Cookie', c.req.header('Cookie'));
    } else if (c.env.CLAUDE_SESSION_TOKEN && c.env.CLAUDE_ORG_ID) {
      const cookieParts = [
        `sessionKey=${c.env.CLAUDE_SESSION_TOKEN}`,
        `lastActiveOrg=${c.env.CLAUDE_ORG_ID}`,
        'anthropic-device-id=8c17d7c5-4d09-4201-a7ab-ff6640d46618',
        'ajs_anonymous_id=8e18e511-a1c8-41de-ab70-a64d0fbf57cf'
      ];
      headers.set('Cookie', cookieParts.join('; '));
    }

    // Proxy the request to Claude.ai
    const response = await fetch(claudeUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(uploadPayload),
      timeout: 30000
    });

    // Parse response
    let responseData: any;
    const contentType = response.headers.get('Content-Type') || '';

    if (contentType.includes('application/json')) {
      responseData = await response.json();
    } else {
      const text = await response.text();
      responseData = { raw_response: text };
    }

    // Check if upload was successful
    if (!response.ok) {
      ProxyLogger.error('Document upload failed from Claude.ai', {
        requestId,
        status: response.status,
        statusText: response.statusText,
        fileName: payload.file_name,
        error: responseData.error || responseData
      });

      // Map status codes appropriately
      const statusCode = response.status === 413 ? 413 : (response.status === 401 ? 401 : (response.status === 404 ? 404 : 500));
      return c.json(
        {
          error: 'Document upload failed',
          message: responseData.message || responseData.error || `Claude.ai returned ${response.status}: ${response.statusText}`,
          requestId,
          details: responseData
        },
        statusCode
      );
    }

    // Log successful upload
    ProxyLogger.info('Document upload successful', {
      requestId,
      orgId,
      projectId,
      fileName: payload.file_name,
      contentSize,
      documentId: responseData.uuid || responseData.id,
      duration: Date.now() - startTime
    });

    // Return the response from Claude.ai with additional headers
    return c.json(
      {
        ...responseData,
        _meta: {
          requestId,
          uploadedAt: new Date().toISOString(),
          processingTime: Date.now() - startTime
        }
      },
      200
    );

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';

    ProxyLogger.error('Document upload error', {
      requestId,
      error: errorMessage,
      duration: Date.now() - startTime
    });

    return c.json(
      {
        error: 'Server error',
        message: errorMessage,
        requestId
      },
      500
    );
  }
});

// Enhanced proxy endpoint with caching and monitoring
app.all('/api/*', async (c) => {
  const requestId = crypto.randomUUID();
  const startTime = Date.now();

  return await PerformanceMonitor.track(`proxy-request-${requestId}`, async () => {
    try {
      const url = new URL(c.req.url);
      let apiPath = url.pathname.replace('/api', '');

      // Handle dynamic organization ID replacement
      if (c.env.CLAUDE_ORG_ID) {
        apiPath = apiPath.replace(/\{org_id\}/g, c.env.CLAUDE_ORG_ID);
        apiPath = apiPath.replace(/\{id\}/g, c.env.CLAUDE_ORG_ID);
      }

      const claudeUrl = `https://claude.ai/api${apiPath}${url.search}`;

      ProxyLogger.info('Proxying request', {
        requestId,
        method: c.req.method,
        originalPath: url.pathname,
        claudeUrl,
        clientIp: c.req.header('CF-Connecting-IP')
      });

      // Check cache for GET requests
      if (c.env.CACHE_STORE && c.req.method === 'GET') {
        const cache = new CacheManager(c.env.CACHE_STORE);
        const cached = await cache.get(c.req.method, apiPath, url.search);

        if (cached) {
          ProxyLogger.info('Serving from cache', { requestId, path: apiPath });
          const response = new Response(JSON.stringify(cached), {
            status: 200,
            headers: {
              'Content-Type': 'application/json',
              'X-Cache': 'HIT',
              'X-Request-ID': requestId
            }
          });
          return response;
        }
      }

    // Prepare headers with enhanced authentication
    const headers = new Headers();

    // Copy relevant headers from the original request
    const headersToForward = [
      'content-type',
      'authorization',
      'user-agent',
      'accept',
      'accept-language',
      'cache-control'
    ];

    headersToForward.forEach(headerName => {
      const value = c.req.header(headerName);
      if (value) {
        headers.set(headerName, value);
      }
    });

    // Enhanced authentication with complete cookie set (based on Python implementation)
    if (c.env.CLAUDE_SESSION_TOKEN && c.env.CLAUDE_ORG_ID) {
      const cookieParts = [
        `sessionKey=${c.env.CLAUDE_SESSION_TOKEN}`,
        `lastActiveOrg=${c.env.CLAUDE_ORG_ID}`,
        'anthropic-device-id=8c17d7c5-4d09-4201-a7ab-ff6640d46618',
        'ajs_anonymous_id=8e18e511-a1c8-41de-ab70-a64d0fbf57cf',
        'CH-prefers-color-scheme=dark',
        'user-sidebar-pinned=false',
        'user-sidebar-visible-on-load=false'
      ];
      headers.set('Cookie', cookieParts.join('; '));
    }

    // Enhanced headers based on Python implementation
    headers.set('User-Agent', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Claude/1.0.0 Chrome/128.0.6613.137 Electron/32.0.1 Safari/537.36');
    headers.set('Accept', 'application/json, text/plain, */*');
    headers.set('Accept-Language', 'en-US,en;q=0.9');
    headers.set('Accept-Encoding', 'gzip, deflate, br, zstd');
    headers.set('Cache-Control', 'no-cache');
    headers.set('Pragma', 'no-cache');
    headers.set('Sec-Fetch-Dest', 'empty');
    headers.set('Sec-Fetch-Mode', 'cors');
    headers.set('Sec-Fetch-Site', 'same-origin');
    headers.set('Origin', 'https://claude.ai');
    headers.set('Referer', 'https://claude.ai/');

    // Anthropic client identification
    headers.set('Anthropic-Client-App', 'com.anthropic.claudefordesktop');
    headers.set('Anthropic-Client-OS-Platform', 'darwin');
    headers.set('Anthropic-Client-OS-Version', '15.4.1');
    headers.set('Anthropic-Client-Platform', 'desktop_app');
    headers.set('Anthropic-Client-Version', '1.0.0');
    headers.set('anthropic-device-id', '8c17d7c5-4d09-4201-a7ab-ff6640d46618');
    headers.set('anthropic-anonymous-id', '8e18e511-a1c8-41de-ab70-a64d0fbf57cf');
    headers.set('anthropic-client-sha', 'unknown');
    headers.set('sec-ch-ua', '"Not.A/Brand";v="99", "Chromium";v="136"');
    headers.set('sec-ch-ua-mobile', '?0');
    headers.set('sec-ch-ua-platform', '"macOS"');

    // Prepare request options
    const requestOptions: RequestInit = {
      method: c.req.method,
      headers: headers,
    };

    // Add body for non-GET requests
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
      requestOptions.body = await c.req.arrayBuffer();
    }

      // Make the request to Claude.ai with timeout
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30000); // 30s timeout

      try {
        const response = await fetch(claudeUrl, {
          ...requestOptions,
          signal: controller.signal
        });

        clearTimeout(timeoutId);

        // Enhanced response logging
        ProxyLogger.info('Claude API response', {
          requestId,
          status: response.status,
          statusText: response.statusText,
          claudeUrl,
          responseTime: Date.now() - startTime
        });

        // Handle non-200 responses
        if (!response.ok) {
          ProxyLogger.warn('Claude API error response', {
            requestId,
            status: response.status,
            statusText: response.statusText,
            claudeUrl
          });
        }

        // Prepare enhanced response headers
        const responseHeaders = new Headers();

        // Copy relevant response headers
        const responseHeadersToForward = [
          'content-type',
          'content-length',
          'cache-control',
          'etag',
          'last-modified'
        ];

        responseHeadersToForward.forEach(headerName => {
          const value = response.headers.get(headerName);
          if (value) {
            responseHeaders.set(headerName, value);
          }
        });

        // Add enhanced headers
        responseHeaders.set('Access-Control-Allow-Origin', '*');
        responseHeaders.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS, PATCH');
        responseHeaders.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-API-Key, Cookie');
        responseHeaders.set('X-Request-ID', requestId);
        responseHeaders.set('X-Response-Time', `${Date.now() - startTime}ms`);
        responseHeaders.set('X-Cache', 'MISS');
        responseHeaders.set('X-Proxy-Version', '2.0.0');

        // Get response body and handle caching
        const responseText = await response.text();
        let responseData: any;

        try {
          responseData = JSON.parse(responseText);
        } catch {
          responseData = responseText;
        }

        // Cache successful GET responses
        if (c.env.CACHE_STORE && c.req.method === 'GET' && response.ok && response.status === 200) {
          const cache = new CacheManager(c.env.CACHE_STORE);
          const cacheTtl = cache.getCacheTTL(apiPath);
          await cache.set(c.req.method, apiPath, url.search, responseData, cacheTtl);
        }

        return new Response(responseText, {
          status: response.status,
          statusText: response.statusText,
          headers: responseHeaders
        });

      } catch (fetchError) {
        clearTimeout(timeoutId);
        throw fetchError;
      }

    } catch (error) {
      const duration = Date.now() - startTime;

      // Enhanced error logging
      ProxyLogger.error('Proxy request failed', {
        requestId,
        error: error instanceof Error ? error.message : 'Unknown error',
        stack: error instanceof Error ? error.stack : undefined,
        claudeUrl,
        method: c.req.method,
        duration,
        clientIp: c.req.header('CF-Connecting-IP')
      });

      // Determine error type and status code
      let statusCode = 500;
      let errorMessage = 'Internal proxy error';

      if (error instanceof Error) {
        if (error.name === 'AbortError') {
          statusCode = 504;
          errorMessage = 'Request timeout';
        } else if (error.message.includes('fetch')) {
          statusCode = 502;
          errorMessage = 'Bad gateway - Claude API unreachable';
        }
      }

      return c.json({
        error: errorMessage,
        message: error instanceof Error ? error.message : 'Unknown error',
        requestId,
        timestamp: new Date().toISOString(),
        duration
      }, statusCode);
    }
  });
});

// Bulk operations endpoint for batch processing
app.post('/bulk', async (c) => {
  const requestId = crypto.randomUUID();

  try {
    const bulkRequest = await c.req.json() as {
      operations: Array<{
        id: string;
        method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
        endpoint: string;
        body?: any;
      }>;
      options?: {
        parallel?: boolean;
        maxConcurrency?: number;
        stopOnError?: boolean;
      };
    };

    const { operations, options = {} } = bulkRequest;
    const { parallel = true, maxConcurrency = 5, stopOnError = false } = options;

    ProxyLogger.info('Bulk operation started', {
      requestId,
      operationCount: operations.length,
      parallel,
      maxConcurrency
    });

    const results: Array<{
      id: string;
      success: boolean;
      status?: number;
      data?: any;
      error?: string;
    }> = [];

    if (parallel) {
      // Process operations in parallel with concurrency limit
      const chunks = [];
      for (let i = 0; i < operations.length; i += maxConcurrency) {
        chunks.push(operations.slice(i, i + maxConcurrency));
      }

      for (const chunk of chunks) {
        const chunkPromises = chunk.map(async (op) => {
          try {
            const url = new URL(`${c.req.url.split('/bulk')[0]}/api${op.endpoint}`);
            const response = await fetch(url.toString(), {
              method: op.method,
              headers: {
                'Content-Type': 'application/json',
                'X-API-Key': c.req.header('X-API-Key') || '',
              },
              ...(op.body && { body: JSON.stringify(op.body) })
            });

            const data = await response.json();
            return {
              id: op.id,
              success: response.ok,
              status: response.status,
              data: response.ok ? data : undefined,
              error: response.ok ? undefined : data.error || 'Request failed'
            };
          } catch (error) {
            return {
              id: op.id,
              success: false,
              error: error instanceof Error ? error.message : 'Unknown error'
            };
          }
        });

        const chunkResults = await Promise.all(chunkPromises);
        results.push(...chunkResults);

        // Stop on first error if configured
        if (stopOnError && chunkResults.some(r => !r.success)) {
          break;
        }
      }
    } else {
      // Process operations sequentially
      for (const op of operations) {
        try {
          const url = new URL(`${c.req.url.split('/bulk')[0]}/api${op.endpoint}`);
          const response = await fetch(url.toString(), {
            method: op.method,
            headers: {
              'Content-Type': 'application/json',
              'X-API-Key': c.req.header('X-API-Key') || '',
            },
            ...(op.body && { body: JSON.stringify(op.body) })
          });

          const data = await response.json();
          const result = {
            id: op.id,
            success: response.ok,
            status: response.status,
            data: response.ok ? data : undefined,
            error: response.ok ? undefined : data.error || 'Request failed'
          };

          results.push(result);

          // Stop on first error if configured
          if (stopOnError && !result.success) {
            break;
          }
        } catch (error) {
          const result = {
            id: op.id,
            success: false,
            error: error instanceof Error ? error.message : 'Unknown error'
          };
          results.push(result);

          if (stopOnError) {
            break;
          }
        }
      }
    }

    const summary = {
      total: operations.length,
      successful: results.filter(r => r.success).length,
      failed: results.filter(r => !r.success).length,
      processed: results.length
    };

    ProxyLogger.info('Bulk operation completed', {
      requestId,
      summary
    });

    return c.json({
      requestId,
      summary,
      results,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    ProxyLogger.error('Bulk operation failed', {
      requestId,
      error: error instanceof Error ? error.message : 'Unknown error'
    });

    return c.json({
      error: 'Bulk operation failed',
      message: error instanceof Error ? error.message : 'Unknown error',
      requestId,
      timestamp: new Date().toISOString()
    }, 500);
  }
});

// Enhanced endpoint discovery
app.get('/endpoints', (c) => {
  const orgId = c.env.CLAUDE_ORG_ID || 'f1f8a19a-2cfe-46d4-90ac-7e923275f907';

  const endpoints = {
    // System endpoints
    system: [
      { path: '/health', methods: ['GET'], description: 'Health check with optional deep diagnostics (?deep=true)' },
      { path: '/analytics', methods: ['GET'], description: 'Analytics and monitoring data (requires API key)' },
      { path: '/endpoints', methods: ['GET'], description: 'This endpoint discovery' },
      { path: '/bulk', methods: ['POST'], description: 'Bulk operations processor' },
      { path: '/instructions', methods: ['GET'], description: 'KB Automation complete API reference' }
    ],

    // Organizations
    organizations: [
      { path: '/api/organizations', methods: ['GET'], description: 'List all organizations', cacheable: true },
      { path: `/api/organizations/${orgId}`, methods: ['GET'], description: 'Get specific organization', cacheable: true }
    ],

    // Projects
    projects: [
      { path: `/api/organizations/${orgId}/projects`, methods: ['GET', 'POST'], description: 'List/create projects', cacheable: true },
      { path: `/api/organizations/${orgId}/projects/count`, methods: ['GET'], description: 'Get project count', cacheable: true },
      { path: `/api/organizations/${orgId}/projects/{project_id}`, methods: ['GET', 'PATCH', 'DELETE'], description: 'Manage specific project', cacheable: true },
      { path: `/api/organizations/${orgId}/projects/{project_id}/kb/resync`, methods: ['POST'], description: 'Resync project knowledge base' },
      { path: `/api/organizations/${orgId}/projects/{project_id}/kb/stats`, methods: ['GET'], description: 'Get knowledge base stats', cacheable: true },
      { path: `/api/organizations/${orgId}/projects/{project_id}/syncs`, methods: ['GET'], description: 'Get project syncs', cacheable: true }
    ],

    // Documents
    documents: [
      { path: `/api/organizations/${orgId}/projects/{project_id}/docs`, methods: ['GET', 'POST'], description: 'List/upload documents (POST supports: file_name, content, tags, status, category, priority, metadata)', cacheable: true },
      { path: `/api/organizations/${orgId}/projects/{project_id}/docs/{doc_id}`, methods: ['GET', 'PATCH', 'DELETE'], description: 'Manage specific document', cacheable: true }
    ],

    // Files
    files: [
      { path: `/api/organizations/${orgId}/projects/{project_id}/files`, methods: ['GET', 'POST'], description: 'List/upload files', cacheable: true },
      { path: `/api/organizations/${orgId}/projects/{project_id}/files/{file_id}`, methods: ['GET', 'DELETE'], description: 'Manage specific file', cacheable: true }
    ],

    // Conversations
    conversations: [
      { path: `/api/organizations/${orgId}/chat_conversations`, methods: ['GET'], description: 'List conversations', cacheable: true },
      { path: `/api/organizations/${orgId}/chat_conversations/count`, methods: ['GET'], description: 'Get conversation count', cacheable: true },
      { path: `/api/organizations/${orgId}/conversations/{conversation_id}/wiggle/download-file`, methods: ['GET'], description: 'Download file created in conversation (?path=/mnt/user-data/outputs/filename.md)' }
    ],

    // KB Automation v3.0.0
    kbAutomation: [
      { path: '/kb/docs', methods: ['GET', 'POST'], description: 'List/upload KB documents' },
      { path: '/kb/docs/:uuid', methods: ['GET', 'PATCH', 'DELETE'], description: 'Manage specific document' },
      { path: '/kb/docs/find', methods: ['GET'], description: 'Find document by name' },
      { path: '/kb/docs/append', methods: ['POST'], description: 'Append content to document' },
      { path: '/kb/docs/append-section', methods: ['POST'], description: 'Append markdown section' },
      { path: '/kb/docs/:uuid/section', methods: ['PATCH'], description: 'Update specific section' },
      { path: '/kb/catalog', methods: ['GET'], description: 'Get complete catalog' },
      { path: '/kb/catalog/stats', methods: ['GET'], description: 'Get catalog statistics' },
      { path: '/kb/catalog/categorize', methods: ['POST'], description: 'Bulk categorize documents' },
      { path: '/kb/catalog/tag', methods: ['POST'], description: 'Bulk tag documents' },
      { path: '/kb/version', methods: ['POST'], description: 'Create version snapshot' },
      { path: '/kb/version/:uuid', methods: ['GET'], description: 'List document versions' },
      { path: '/kb/batch-append', methods: ['POST'], description: 'Batch append operations' }
    ],

    // Network orchestration endpoints
    network: [
      { path: '/network/multi-api', methods: ['POST'], description: 'Multi-API orchestration with Claude, Cloudflare, and external services' },
      { path: '/webhooks/{service}', methods: ['POST'], description: 'Webhook receiver for GitHub, Cloudflare, and other services' },
      { path: '/network/utils/dns-lookup', methods: ['GET'], description: 'DNS lookup utility (?hostname=example.com)' },
      { path: '/network/utils/ping', methods: ['GET'], description: 'Network ping utility (?target=example.com)' },
      { path: '/network/utils/trace-route', methods: ['GET'], description: 'Network trace route utility (?destination=example.com)' },
      { path: '/integrations/{service}/*', methods: ['GET', 'POST', 'PUT', 'DELETE'], description: 'External API integrations (GitHub, OpenAI, Anthropic)' }
    ],

    // Database Management - Servicer/Property/Timeline Operations
    databaseManagement: [
      // Servicer Operations
      { path: '/db/servicers', methods: ['POST'], description: 'Create legal servicer (defendant)' },
      { path: '/db/servicers', methods: ['GET'], description: 'List all servicers sorted by liability percentage' },
      { path: '/db/servicers/:servicer_id', methods: ['GET'], description: 'Get specific servicer details' },
      { path: '/db/servicers/:servicer_id', methods: ['PUT'], description: 'Update servicer information' },

      // Property Operations
      { path: '/db/properties', methods: ['POST'], description: 'Create property record' },
      { path: '/db/properties', methods: ['GET'], description: 'List properties (filterable by ?county=)' },
      { path: '/db/properties/:property_id', methods: ['GET'], description: 'Get specific property details' },

      // Timeline Events
      { path: '/db/timeline-events', methods: ['POST'], description: 'Create timeline event (linked to servicer/property)' },
      { path: '/db/timeline-events/servicer/:servicer_id', methods: ['GET'], description: 'Get all events for a servicer' },
      { path: '/db/timeline-events/property/:property_id', methods: ['GET'], description: 'Get all events for a property' },

      // Servicer-Case Assignments
      { path: '/db/servicer-assignments', methods: ['POST'], description: 'Create servicer-case assignment' },
      { path: '/db/servicer-assignments/servicer/:servicer_id', methods: ['GET'], description: 'Get all case assignments for servicer' },

      // Case Strategy
      { path: '/db/case-strategy', methods: ['POST'], description: 'Create case strategy (settlement/litigation plan)' },
      { path: '/db/case-strategy/servicer/:servicer_id', methods: ['GET'], description: 'Get case strategies for servicer' },

      // Database Management
      { path: '/db/init', methods: ['POST'], description: 'Initialize/recreate database schema (servicer/property/timeline tables)' },
      { path: '/db/health', methods: ['GET'], description: 'Database health check' },

      // Project/Case/Document Operations (existing)
      { path: '/db/projects', methods: ['POST'], description: 'Create project' },
      { path: '/db/projects/:org_id', methods: ['GET'], description: 'List projects' },
      { path: '/db/projects/:project_id', methods: ['PUT'], description: 'Update project' },
      { path: '/db/cases', methods: ['POST'], description: 'Create case' },
      { path: '/db/cases/:org_id', methods: ['GET'], description: 'List cases' },
      { path: '/db/documents', methods: ['POST'], description: 'Create document record' },
      { path: '/db/documents/:case_id', methods: ['GET'], description: 'List documents by case' },
      { path: '/db/documents/:uuid', methods: ['PUT'], description: 'Update document (audit logged)' },
      { path: '/db/documents/:uuid', methods: ['DELETE'], description: 'Delete document (audit logged)' },
      { path: '/db/audit/:doc_id', methods: ['GET'], description: 'Get document audit trail' }
    ],

    // Convenience endpoints (proxy shortcuts)
    convenience: [
      { path: '/projects', methods: ['GET'], description: 'Simplified project listing with automatic org_id' },
      { path: '/organizations', methods: ['GET'], description: 'Simplified organization listing' },
      { path: `/conversations/{project_id}`, methods: ['GET'], description: 'Get project conversations' }
    ]
  };

  return c.json({
    message: 'Claude API Proxy + KB Automation - Complete Endpoint Reference',
    version: '3.0.0',
    baseUrl: c.req.url.split('/endpoints')[0],
    orgId,
    endpoints,
    features: {
      allHttpMethods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
      claudeProxy: true,
      kbAutomation: true,
      kbCatalog: true,
      appendOperations: true,
      versionControl: true,
      bulkOperations: true,
      networkOrchestration: true,
      webhookSupport: true,
      externalIntegrations: true,
      networkUtils: true,
      // NEW: Multi-Servicer Legal Case Management
      databaseManagement: true,
      servicerTracking: true,
      propertyManagement: true,
      timelineEvents: true,
      caseStrategy: true,
      auditLogging: true,
      multiServicerSupport: true,
      caching: !!c.env.CACHE_STORE,
      rateLimit: !!c.env.RATE_LIMITER,
      authentication: !!c.env.PROXY_API_KEY,
      monitoring: true
    },
    usage: {
      kb: {
        url: '/instructions',
        method: 'GET',
        description: 'Get complete KB Automation API reference'
      },
      bulk: {
        url: '/bulk',
        method: 'POST',
        example: {
          operations: [
            { id: '1', method: 'GET', endpoint: '/organizations' },
            { id: '2', method: 'GET', endpoint: `/organizations/${orgId}/projects` }
          ],
          options: { parallel: true, maxConcurrency: 5 }
        }
      },
      javascript: {
        basic: `fetch('${c.req.url.split('/endpoints')[0]}/api/organizations/${orgId}/projects')`,
        withAuth: `fetch('${c.req.url.split('/endpoints')[0]}/api/...', { headers: { 'X-API-Key': 'your-key' } })`,
        bulk: `fetch('${c.req.url.split('/endpoints')[0]}/bulk', { method: 'POST', body: JSON.stringify({...}) })`
      }
    }
  });
});

// =============================================================================
// NETWORK ORCHESTRATION ENDPOINTS
// =============================================================================

// Multi-API orchestration endpoint
app.post('/network/multi-api', async (c) => {
  try {
    const { operations, options = {} } = await c.req.json() as {
      operations: Array<{
        id: string;
        service: 'claude' | 'cloudflare' | 'external';
        endpoint: string;
        method?: string;
        body?: any;
        headers?: Record<string, string>;
      }>;
      options: {
        parallel?: boolean;
        maxConcurrency?: number;
        timeout?: number;
      };
    };

    const requestId = crypto.randomUUID();
    const startTime = Date.now();

    ProxyLogger.info('Multi-API orchestration started', {
      requestId,
      operationCount: operations.length,
      parallel: options.parallel
    });

    const executeOperation = async (operation: any) => {
      const opStart = Date.now();
      try {
        let url: string;
        let headers: Record<string, string> = operation.headers || {};

        switch (operation.service) {
          case 'claude':
            // Use our existing Claude proxy
            url = `${new URL(c.req.url).origin}${operation.endpoint}`;
            break;
          case 'cloudflare':
            // Cloudflare API calls
            url = `https://api.cloudflare.com/client/v4${operation.endpoint}`;
            headers['Authorization'] = `Bearer ${c.env.CLOUDFLARE_API_TOKEN}`;
            headers['Content-Type'] = 'application/json';
            break;
          case 'external':
            // External API calls (fully qualified URLs)
            url = operation.endpoint;
            break;
          default:
            throw new Error(`Unsupported service: ${operation.service}`);
        }

        const response = await fetch(url, {
          method: operation.method || 'GET',
          headers,
          body: operation.body ? JSON.stringify(operation.body) : undefined,
          signal: AbortSignal.timeout(options.timeout || 30000)
        });

        const result = await response.json();
        const duration = Date.now() - opStart;

        return {
          id: operation.id,
          status: 'success',
          data: result,
          meta: {
            status: response.status,
            duration,
            service: operation.service
          }
        };
      } catch (error) {
        return {
          id: operation.id,
          status: 'error',
          error: error instanceof Error ? error.message : 'Unknown error',
          meta: {
            duration: Date.now() - opStart,
            service: operation.service
          }
        };
      }
    };

    let results: any[];

    if (options.parallel) {
      // Execute operations in parallel with concurrency control
      const concurrency = Math.min(options.maxConcurrency || 5, operations.length);
      const chunks = [];
      for (let i = 0; i < operations.length; i += concurrency) {
        chunks.push(operations.slice(i, i + concurrency));
      }

      results = [];
      for (const chunk of chunks) {
        const chunkResults = await Promise.all(chunk.map(executeOperation));
        results.push(...chunkResults);
      }
    } else {
      // Execute operations sequentially
      results = [];
      for (const operation of operations) {
        results.push(await executeOperation(operation));
      }
    }

    const totalDuration = Date.now() - startTime;
    const successCount = results.filter(r => r.status === 'success').length;

    ProxyLogger.info('Multi-API orchestration completed', {
      requestId,
      totalDuration,
      successCount,
      totalCount: operations.length
    });

    return c.json({
      requestId,
      results,
      summary: {
        total: operations.length,
        successful: successCount,
        failed: operations.length - successCount,
        duration: totalDuration,
        parallel: options.parallel
      }
    });

  } catch (error) {
    ProxyLogger.error('Multi-API orchestration failed', {
      error: error instanceof Error ? error.message : 'Unknown error'
    });
    return c.json({ error: 'Multi-API orchestration failed' }, 500);
  }
});

// Webhook receiver endpoint
app.post('/webhooks/:service', async (c) => {
  const service = c.req.param('service');
  const signature = c.req.header('X-Signature') || c.req.header('X-Hub-Signature');

  try {
    const payload = await c.req.json();
    const timestamp = Date.now();

    ProxyLogger.info('Webhook received', {
      service,
      hasSignature: !!signature,
      timestamp
    });

    // Store webhook for processing
    if (c.env.CACHE_STORE) {
      const webhookKey = `webhook:${service}:${timestamp}`;
      await c.env.CACHE_STORE.put(webhookKey, JSON.stringify({
        service,
        payload,
        signature,
        timestamp,
        processed: false
      }), { expirationTtl: 86400 }); // 24 hours
    }

    // Trigger processing based on service
    switch (service) {
      case 'github':
        // Handle GitHub webhook
        if (payload.action && payload.repository) {
          ProxyLogger.info('GitHub webhook processed', {
            action: payload.action,
            repository: payload.repository.name
          });
        }
        break;
      case 'cloudflare':
        // Handle Cloudflare webhook
        if (payload.zone_id) {
          ProxyLogger.info('Cloudflare webhook processed', {
            zoneId: payload.zone_id
          });
        }
        break;
      default:
        ProxyLogger.info('Generic webhook processed', { service });
    }

    return c.json({
      status: 'received',
      service,
      timestamp,
      processed: true
    });

  } catch (error) {
    ProxyLogger.error('Webhook processing failed', {
      service,
      error: error instanceof Error ? error.message : 'Unknown error'
    });
    return c.json({ error: 'Webhook processing failed' }, 500);
  }
});

// Network utilities endpoint
app.get('/network/utils/:action', async (c) => {
  const action = c.req.param('action');

  try {
    switch (action) {
      case 'dns-lookup':
        const hostname = c.req.query('hostname');
        if (!hostname) {
          return c.json({ error: 'hostname parameter required' }, 400);
        }

        // Basic DNS lookup using fetch
        try {
          const response = await fetch(`https://${hostname}`, {
            method: 'HEAD',
            signal: AbortSignal.timeout(5000)
          });
          return c.json({
            hostname,
            reachable: true,
            status: response.status,
            headers: Object.fromEntries(response.headers.entries())
          });
        } catch (error) {
          return c.json({
            hostname,
            reachable: false,
            error: error instanceof Error ? error.message : 'Unknown error'
          });
        }

      case 'ping':
        const target = c.req.query('target');
        if (!target) {
          return c.json({ error: 'target parameter required' }, 400);
        }

        const start = Date.now();
        try {
          await fetch(`https://${target}`, {
            method: 'HEAD',
            signal: AbortSignal.timeout(5000)
          });
          const latency = Date.now() - start;
          return c.json({
            target,
            latency,
            status: 'success'
          });
        } catch (error) {
          return c.json({
            target,
            latency: Date.now() - start,
            status: 'failed',
            error: error instanceof Error ? error.message : 'Unknown error'
          });
        }

      case 'trace-route':
        // Simplified trace route using multiple endpoints
        const dest = c.req.query('destination');
        if (!dest) {
          return c.json({ error: 'destination parameter required' }, 400);
        }

        const hops = [
          'cloudflare.com',
          'google.com',
          dest
        ];

        const traceResults = await Promise.all(
          hops.map(async (hop, index) => {
            const hopStart = Date.now();
            try {
              await fetch(`https://${hop}`, {
                method: 'HEAD',
                signal: AbortSignal.timeout(3000)
              });
              return {
                hop: index + 1,
                host: hop,
                latency: Date.now() - hopStart,
                status: 'success'
              };
            } catch (error) {
              return {
                hop: index + 1,
                host: hop,
                latency: Date.now() - hopStart,
                status: 'failed'
              };
            }
          })
        );

        return c.json({
          destination: dest,
          hops: traceResults
        });

      default:
        return c.json({ error: 'Unknown network utility action' }, 400);
    }
  } catch (error) {
    return c.json({
      error: 'Network utility failed',
      details: error instanceof Error ? error.message : 'Unknown error'
    }, 500);
  }
});

// External API integration endpoints
app.all('/integrations/:service/*', async (c) => {
  const service = c.req.param('service');
  const path = c.req.param('*');

  try {
    let baseUrl: string;
    let headers: Record<string, string> = {};

    switch (service) {
      case 'github':
        baseUrl = 'https://api.github.com';
        headers['User-Agent'] = 'Claude-Proxy/2.0';
        if (c.env.GITHUB_TOKEN) {
          headers['Authorization'] = `token ${c.env.GITHUB_TOKEN}`;
        }
        break;
      case 'openai':
        baseUrl = 'https://api.openai.com/v1';
        if (c.env.OPENAI_API_KEY) {
          headers['Authorization'] = `Bearer ${c.env.OPENAI_API_KEY}`;
        }
        break;
      case 'anthropic':
        baseUrl = 'https://api.anthropic.com/v1';
        if (c.env.ANTHROPIC_API_KEY) {
          headers['x-api-key'] = c.env.ANTHROPIC_API_KEY;
        }
        break;
      default:
        return c.json({ error: `Unsupported service: ${service}` }, 400);
    }

    const url = `${baseUrl}/${path}`;
    const method = c.req.method;
    const body = method !== 'GET' ? await c.req.text() : undefined;

    // Copy relevant headers from request
    const requestHeaders = new Headers(headers);
    if (c.req.header('Content-Type')) {
      requestHeaders.set('Content-Type', c.req.header('Content-Type')!);
    }

    const response = await fetch(url, {
      method,
      headers: requestHeaders,
      body,
      signal: AbortSignal.timeout(30000)
    });

    const responseData = await response.text();

    ProxyLogger.info('External API integration', {
      service,
      path,
      method,
      status: response.status
    });

    return new Response(responseData, {
      status: response.status,
      headers: {
        'Content-Type': response.headers.get('Content-Type') || 'application/json',
        'Access-Control-Allow-Origin': '*',
        'X-Integration-Service': service
      }
    });

  } catch (error) {
    ProxyLogger.error('External API integration failed', {
      service,
      error: error instanceof Error ? error.message : 'Unknown error'
    });
    return c.json({ error: 'External API integration failed' }, 500);
  }
});

// Convenience endpoints for common operations
app.get('/projects', async (c) => {
  const orgId = c.req.query('org_id') || c.env.CLAUDE_ORG_ID;
  if (!orgId) {
    return c.json({ error: 'Organization ID required' }, 400);
  }

  const includeHarmony = c.req.query('include_harmony_projects') || 'true';
  const limit = c.req.query('limit') || '30';
  const starred = c.req.query('starred');

  let url = `/api/organizations/${orgId}/projects?include_harmony_projects=${includeHarmony}&limit=${limit}`;
  if (starred) {
    url += `&starred=${starred}`;
  }

  // Forward to the main proxy handler
  return app.fetch(new Request(`${new URL(c.req.url).origin}${url}`, {
    method: 'GET',
    headers: c.req.raw.headers
  }), c.env);
});

app.get('/conversations/:projectId', async (c) => {
  const projectId = c.req.param('projectId');
  const limit = c.req.query('limit') || '50';
  const orgId = c.env.CLAUDE_ORG_ID;

  if (!orgId) {
    return c.json({ error: 'Organization ID required' }, 400);
  }

  const url = `/api/organizations/${orgId}/projects/${projectId}/conversations?limit=${limit}`;

  return app.fetch(new Request(`${new URL(c.req.url).origin}${url}`, {
    method: 'GET',
    headers: c.req.raw.headers
  }), c.env);
});

app.get('/organizations', async (c) => {
  const url = '/api/organizations';

  return app.fetch(new Request(`${new URL(c.req.url).origin}${url}`, {
    method: 'GET',
    headers: c.req.raw.headers
  }), c.env);
});

// =============================================================================
// PROJECT MANAGEMENT ENDPOINTS (v3.1.0 - NEW)
// =============================================================================

// GET /api/organizations/{orgId}/projects - List all projects with filtering
app.get('/api/organizations/:orgId/projects', async (c) => {
  const requestId = crypto.randomUUID();
  const startTime = Date.now();

  try {
    const orgId = c.req.param('orgId');

    // Extract query parameters
    const limit = c.req.query('limit') || '30';
    const creatorFilter = c.req.query('creator_filter');
    const starred = c.req.query('starred');
    const type = c.req.query('type');
    const includeHarmony = c.req.query('include_harmony_projects') || 'true';

    // Build query string
    let queryParams = `limit=${limit}&include_harmony_projects=${includeHarmony}`;
    if (creatorFilter) queryParams += `&creator_filter=${creatorFilter}`;
    if (starred) queryParams += `&starred=${starred}`;
    if (type) queryParams += `&type=${type}`;

    const claudeUrl = `https://claude.ai/api/organizations/${orgId}/projects?${queryParams}`;

    // Check cache first
    if (c.env.CACHE_STORE) {
      const cache = new CacheManager(c.env.CACHE_STORE);
      const cached = await cache.get('GET', `/api/organizations/${orgId}/projects`, queryParams);
      if (cached) {
        ProxyLogger.info('Projects served from cache', { requestId, orgId });
        return c.json({
          ...cached,
          _meta: {
            ...cached._meta,
            cached: true,
            requestId
          }
        });
      }
    }

    const headers = new Headers();
    headers.set('Accept', 'application/json');
    if (c.req.header('Cookie')) {
      headers.set('Cookie', c.req.header('Cookie'));
    } else if (c.env.CLAUDE_SESSION_TOKEN) {
      headers.set('Cookie', `sessionKey=${c.env.CLAUDE_SESSION_TOKEN}`);
    }

    const response = await fetch(claudeUrl, {
      method: 'GET',
      headers,
      timeout: 30000
    });

    if (!response.ok) {
      ProxyLogger.error('Projects fetch failed', {
        requestId,
        status: response.status,
        statusText: response.statusText
      });
      return c.json({
        error: 'Failed to fetch projects',
        message: `Claude.ai returned ${response.status}`,
        requestId
      }, response.status);
    }

    const projectsData = await response.json();

    // Cache the response (3-minute TTL)
    if (c.env.CACHE_STORE) {
      const cache = new CacheManager(c.env.CACHE_STORE);
      await cache.set('GET', `/api/organizations/${orgId}/projects`, queryParams, projectsData, 180);
    }

    ProxyLogger.info('Projects retrieved successfully', {
      requestId,
      orgId,
      count: projectsData?.length || 0,
      duration: Date.now() - startTime
    });

    return c.json({
      ...projectsData,
      _meta: {
        requestId,
        retrievedAt: new Date().toISOString(),
        processingTime: Date.now() - startTime,
        cached: false
      }
    });

  } catch (error) {
    ProxyLogger.error('Projects endpoint error', {
      requestId,
      error: error instanceof Error ? error.message : 'Unknown',
      duration: Date.now() - startTime
    });
    return c.json({
      error: 'Server error',
      message: error instanceof Error ? error.message : 'Unknown error',
      requestId
    }, 500);
  }
});

// GET /api/organizations/{orgId}/projects_v2 - Advanced project search
app.get('/api/organizations/:orgId/projects_v2', async (c) => {
  const requestId = crypto.randomUUID();
  const startTime = Date.now();

  try {
    const orgId = c.req.param('orgId');

    // Extract advanced query parameters
    const searchQuery = c.req.query('searchQuery');
    const limit = c.req.query('limit') || '30';
    const offset = c.req.query('offset') || '0';
    const orderBy = c.req.query('order_by') || 'created_at';
    const isArchived = c.req.query('is_archived');
    const filter = c.req.query('filter');

    // Build query string
    let queryParams = `limit=${limit}&offset=${offset}&order_by=${orderBy}`;
    if (searchQuery) queryParams += `&searchQuery=${encodeURIComponent(searchQuery)}`;
    if (isArchived) queryParams += `&is_archived=${isArchived}`;
    if (filter) queryParams += `&filter=${encodeURIComponent(filter)}`;

    const claudeUrl = `https://claude.ai/api/organizations/${orgId}/projects_v2?${queryParams}`;

    const headers = new Headers();
    headers.set('Accept', 'application/json');
    if (c.req.header('Cookie')) {
      headers.set('Cookie', c.req.header('Cookie'));
    } else if (c.env.CLAUDE_SESSION_TOKEN) {
      headers.set('Cookie', `sessionKey=${c.env.CLAUDE_SESSION_TOKEN}`);
    }

    const response = await fetch(claudeUrl, {
      method: 'GET',
      headers,
      timeout: 30000
    });

    if (!response.ok) {
      return c.json({
        error: 'Advanced project search failed',
        message: `Claude.ai returned ${response.status}`,
        requestId
      }, response.status);
    }

    const data = await response.json();

    ProxyLogger.info('Advanced projects search completed', {
      requestId,
      orgId,
      searchQuery,
      limit,
      offset,
      duration: Date.now() - startTime
    });

    return c.json({
      ...data,
      _meta: {
        requestId,
        retrievedAt: new Date().toISOString(),
        processingTime: Date.now() - startTime
      }
    });

  } catch (error) {
    ProxyLogger.error('Projects v2 endpoint error', {
      requestId,
      error: error instanceof Error ? error.message : 'Unknown'
    });
    return c.json({
      error: 'Server error',
      requestId
    }, 500);
  }
});

// GET /api/organizations/{orgId}/projects/{projectId} - Get single project details
app.get('/api/organizations/:orgId/projects/:projectId', async (c) => {
  const requestId = crypto.randomUUID();
  const orgId = c.req.param('orgId');
  const projectId = c.req.param('projectId');

  try {
    const claudeUrl = `https://claude.ai/api/organizations/${orgId}/projects/${projectId}`;

    const headers = new Headers();
    headers.set('Accept', 'application/json');
    if (c.req.header('Cookie')) {
      headers.set('Cookie', c.req.header('Cookie'));
    } else if (c.env.CLAUDE_SESSION_TOKEN) {
      headers.set('Cookie', `sessionKey=${c.env.CLAUDE_SESSION_TOKEN}`);
    }

    const response = await fetch(claudeUrl, {
      method: 'GET',
      headers,
      timeout: 30000
    });

    if (!response.ok) {
      return c.json({
        error: 'Failed to fetch project',
        message: `Claude.ai returned ${response.status}`,
        requestId
      }, response.status);
    }

    const projectData = await response.json();

    return c.json({
      ...projectData,
      _meta: {
        requestId,
        retrievedAt: new Date().toISOString()
      }
    });

  } catch (error) {
    ProxyLogger.error('Project detail endpoint error', {
      requestId,
      orgId,
      projectId,
      error: error instanceof Error ? error.message : 'Unknown'
    });
    return c.json({
      error: 'Server error',
      requestId
    }, 500);
  }
});

// PUT /api/organizations/{orgId}/projects/{projectId} - Update project settings
app.put('/api/organizations/:orgId/projects/:projectId', async (c) => {
  const requestId = crypto.randomUUID();
  const orgId = c.req.param('orgId');
  const projectId = c.req.param('projectId');

  try {
    const payload = await c.req.json();

    // Validate payload
    if (!payload.prompt_template && Object.keys(payload).length === 0) {
      return c.json({
        error: 'Bad request',
        message: 'At least one field is required for update',
        requestId
      }, 400);
    }

    const claudeUrl = `https://claude.ai/api/organizations/${orgId}/projects/${projectId}`;

    const headers = new Headers();
    headers.set('Content-Type', 'application/json');
    if (c.req.header('Cookie')) {
      headers.set('Cookie', c.req.header('Cookie'));
    } else if (c.env.CLAUDE_SESSION_TOKEN) {
      headers.set('Cookie', `sessionKey=${c.env.CLAUDE_SESSION_TOKEN}`);
    }

    const response = await fetch(claudeUrl, {
      method: 'PUT',
      headers,
      body: JSON.stringify(payload),
      timeout: 30000
    });

    if (!response.ok) {
      return c.json({
        error: 'Project update failed',
        message: `Claude.ai returned ${response.status}`,
        requestId
      }, response.status);
    }

    const updatedProject = await response.json();

    ProxyLogger.info('Project updated', {
      requestId,
      orgId,
      projectId,
      updateFields: Object.keys(payload)
    });

    return c.json({
      ...updatedProject,
      _meta: {
        requestId,
        updatedAt: new Date().toISOString()
      }
    }, 202);

  } catch (error) {
    ProxyLogger.error('Project update error', {
      requestId,
      orgId,
      projectId,
      error: error instanceof Error ? error.message : 'Unknown'
    });
    return c.json({
      error: 'Server error',
      requestId
    }, 500);
  }
});

// POST /api/organizations/{orgId}/projects/{projectId}/sync - Trigger KB sync
app.post('/api/organizations/:orgId/projects/:projectId/sync', async (c) => {
  const requestId = crypto.randomUUID();
  const orgId = c.req.param('orgId');
  const projectId = c.req.param('projectId');

  try {
    const payload = await c.req.json();

    const claudeUrl = `https://claude.ai/api/organizations/${orgId}/projects/${projectId}/sync`;

    const headers = new Headers();
    headers.set('Content-Type', 'application/json');
    if (c.req.header('Cookie')) {
      headers.set('Cookie', c.req.header('Cookie'));
    } else if (c.env.CLAUDE_SESSION_TOKEN) {
      headers.set('Cookie', `sessionKey=${c.env.CLAUDE_SESSION_TOKEN}`);
    }

    const response = await fetch(claudeUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      timeout: 30000
    });

    if (!response.ok) {
      return c.json({
        error: 'Sync failed',
        message: `Claude.ai returned ${response.status}`,
        requestId
      }, response.status);
    }

    const syncResult = await response.json();

    ProxyLogger.info('KB sync triggered', {
      requestId,
      orgId,
      projectId,
      status: 'initiated'
    });

    return c.json({
      ...syncResult,
      _meta: {
        requestId,
        initiatedAt: new Date().toISOString()
      }
    }, 202);

  } catch (error) {
    ProxyLogger.error('KB sync error', {
      requestId,
      orgId,
      projectId,
      error: error instanceof Error ? error.message : 'Unknown'
    });
    return c.json({
      error: 'Server error',
      requestId
    }, 500);
  }
});

// =============================================================================
// CONVERSATION MANAGEMENT ENDPOINTS (v3.1.0 - ENHANCED)
// =============================================================================

// GET /api/organizations/{orgId}/chat_conversations - List conversations
app.get('/api/organizations/:orgId/chat_conversations', async (c) => {
  const requestId = crypto.randomUUID();
  const orgId = c.req.param('orgId');

  try {
    const limit = c.req.query('limit') || '50';
    const starred = c.req.query('starred');

    let queryParams = `limit=${limit}`;
    if (starred) queryParams += `&starred=${starred}`;

    const claudeUrl = `https://claude.ai/api/organizations/${orgId}/chat_conversations?${queryParams}`;

    const headers = new Headers();
    headers.set('Accept', 'application/json');
    if (c.req.header('Cookie')) {
      headers.set('Cookie', c.req.header('Cookie'));
    } else if (c.env.CLAUDE_SESSION_TOKEN) {
      headers.set('Cookie', `sessionKey=${c.env.CLAUDE_SESSION_TOKEN}`);
    }

    const response = await fetch(claudeUrl, {
      method: 'GET',
      headers,
      timeout: 30000
    });

    if (!response.ok) {
      return c.json({
        error: 'Failed to list conversations',
        message: `Claude.ai returned ${response.status}`,
        requestId
      }, response.status);
    }

    const conversations = await response.json();

    return c.json({
      ...conversations,
      _meta: {
        requestId,
        retrievedAt: new Date().toISOString()
      }
    });

  } catch (error) {
    ProxyLogger.error('Conversations list error', {
      requestId,
      orgId,
      error: error instanceof Error ? error.message : 'Unknown'
    });
    return c.json({
      error: 'Server error',
      requestId
    }, 500);
  }
});

// GET /api/organizations/{orgId}/chat_conversations/count_all - Count all conversations
app.get('/api/organizations/:orgId/chat_conversations/count_all', async (c) => {
  const requestId = crypto.randomUUID();
  const orgId = c.req.param('orgId');

  try {
    const claudeUrl = `https://claude.ai/api/organizations/${orgId}/chat_conversations/count_all`;

    const headers = new Headers();
    headers.set('Accept', 'application/json');
    if (c.req.header('Cookie')) {
      headers.set('Cookie', c.req.header('Cookie'));
    } else if (c.env.CLAUDE_SESSION_TOKEN) {
      headers.set('Cookie', `sessionKey=${c.env.CLAUDE_SESSION_TOKEN}`);
    }

    const response = await fetch(claudeUrl, {
      method: 'GET',
      headers,
      timeout: 30000
    });

    if (!response.ok) {
      return c.json({
        error: 'Failed to count conversations',
        message: `Claude.ai returned ${response.status}`,
        requestId
      }, response.status);
    }

    const countData = await response.json();

    return c.json({
      ...countData,
      _meta: {
        requestId,
        retrievedAt: new Date().toISOString()
      }
    });

  } catch (error) {
    ProxyLogger.error('Conversations count error', {
      requestId,
      orgId,
      error: error instanceof Error ? error.message : 'Unknown'
    });
    return c.json({
      error: 'Server error',
      requestId
    }, 500);
  }
});

// GET /api/organizations/{orgId}/projects/{projectId}/conversations_v2 - Project conversations with pagination
app.get('/api/organizations/:orgId/projects/:projectId/conversations_v2', async (c) => {
  const requestId = crypto.randomUUID();
  const orgId = c.req.param('orgId');
  const projectId = c.req.param('projectId');

  try {
    const limit = c.req.query('limit') || '20';
    const offset = c.req.query('offset') || '0';

    let queryParams = `limit=${limit}&offset=${offset}`;

    const claudeUrl = `https://claude.ai/api/organizations/${orgId}/projects/${projectId}/conversations_v2?${queryParams}`;

    const headers = new Headers();
    headers.set('Accept', 'application/json');
    if (c.req.header('Cookie')) {
      headers.set('Cookie', c.req.header('Cookie'));
    } else if (c.env.CLAUDE_SESSION_TOKEN) {
      headers.set('Cookie', `sessionKey=${c.env.CLAUDE_SESSION_TOKEN}`);
    }

    const response = await fetch(claudeUrl, {
      method: 'GET',
      headers,
      timeout: 30000
    });

    if (!response.ok) {
      return c.json({
        error: 'Failed to fetch project conversations',
        message: `Claude.ai returned ${response.status}`,
        requestId
      }, response.status);
    }

    const conversations = await response.json();

    return c.json({
      ...conversations,
      _meta: {
        requestId,
        retrievedAt: new Date().toISOString(),
        limit: parseInt(limit),
        offset: parseInt(offset)
      }
    });

  } catch (error) {
    ProxyLogger.error('Project conversations error', {
      requestId,
      orgId,
      projectId,
      error: error instanceof Error ? error.message : 'Unknown'
    });
    return c.json({
      error: 'Server error',
      requestId
    }, 500);
  }
});

// =============================================================================
// MEMORY & CONTROL ENDPOINTS (v3.1.0 - NEW)
// =============================================================================

// GET /api/organizations/{orgId}/memory - Retrieve memory graph
app.get('/api/organizations/:orgId/memory', async (c) => {
  const requestId = crypto.randomUUID();
  const orgId = c.req.param('orgId');
  const projectUuid = c.req.query('project_uuid');

  try {
    let claudeUrl = `https://claude.ai/api/organizations/${orgId}/memory`;
    if (projectUuid) {
      claudeUrl += `?project_uuid=${projectUuid}`;
    }

    const headers = new Headers();
    headers.set('Accept', 'application/json');
    if (c.req.header('Cookie')) {
      headers.set('Cookie', c.req.header('Cookie'));
    } else if (c.env.CLAUDE_SESSION_TOKEN) {
      headers.set('Cookie', `sessionKey=${c.env.CLAUDE_SESSION_TOKEN}`);
    }

    const response = await fetch(claudeUrl, {
      method: 'GET',
      headers,
      timeout: 30000
    });

    if (!response.ok) {
      return c.json({
        error: 'Failed to retrieve memory',
        message: `Claude.ai returned ${response.status}`,
        requestId
      }, response.status);
    }

    const memoryData = await response.json();

    return c.json({
      ...memoryData,
      _meta: {
        requestId,
        retrievedAt: new Date().toISOString()
      }
    });

  } catch (error) {
    ProxyLogger.error('Memory retrieval error', {
      requestId,
      orgId,
      error: error instanceof Error ? error.message : 'Unknown'
    });
    return c.json({
      error: 'Server error',
      requestId
    }, 500);
  }
});

// PUT /api/organizations/{orgId}/memory/controls - Configure memory controls
app.put('/api/organizations/:orgId/memory/controls', async (c) => {
  const requestId = crypto.randomUUID();
  const orgId = c.req.param('orgId');

  try {
    const payload = await c.req.json();

    if (!payload.controls || !payload.project_uuid) {
      return c.json({
        error: 'Bad request',
        message: 'controls and project_uuid are required',
        requestId
      }, 400);
    }

    const claudeUrl = `https://claude.ai/api/organizations/${orgId}/memory/controls`;

    const headers = new Headers();
    headers.set('Content-Type', 'application/json');
    if (c.req.header('Cookie')) {
      headers.set('Cookie', c.req.header('Cookie'));
    } else if (c.env.CLAUDE_SESSION_TOKEN) {
      headers.set('Cookie', `sessionKey=${c.env.CLAUDE_SESSION_TOKEN}`);
    }

    const response = await fetch(claudeUrl, {
      method: 'PUT',
      headers,
      body: JSON.stringify(payload),
      timeout: 30000
    });

    if (!response.ok) {
      return c.json({
        error: 'Memory control update failed',
        message: `Claude.ai returned ${response.status}`,
        requestId
      }, response.status);
    }

    const updatedControls = await response.json();

    ProxyLogger.info('Memory controls updated', {
      requestId,
      orgId,
      projectUuid: payload.project_uuid
    });

    return c.json({
      ...updatedControls,
      _meta: {
        requestId,
        updatedAt: new Date().toISOString()
      }
    }, 200);

  } catch (error) {
    ProxyLogger.error('Memory controls error', {
      requestId,
      orgId,
      error: error instanceof Error ? error.message : 'Unknown'
    });
    return c.json({
      error: 'Server error',
      requestId
    }, 500);
  }
});

// =============================================================================
// MODEL CONFIGURATION ENDPOINTS (v3.1.0 - NEW)
// =============================================================================

// GET /api/organizations/{orgId}/model_configs/{modelId} - Get model configuration
app.get('/api/organizations/:orgId/model_configs/:modelId', async (c) => {
  const requestId = crypto.randomUUID();
  const orgId = c.req.param('orgId');
  const modelId = c.req.param('modelId');

  try {
    // Validate model ID
    const validModels = [
      'claude-3-5-haiku-20241022',
      'claude-3-7-sonnet-20250219',
      'claude-3-opus-20240229',
      'claude-haiku-4-5-20251001',
      'claude-opus-4-1-20250805',
      'claude-opus-4-20250514',
      'claude-sonnet-4-20250514',
      'claude-sonnet-4-5-20250929'
    ];

    if (!validModels.includes(modelId)) {
      return c.json({
        error: 'Invalid model ID',
        message: `Model '${modelId}' not found. Valid models: ${validModels.join(', ')}`,
        requestId
      }, 400);
    }

    const claudeUrl = `https://claude.ai/api/organizations/${orgId}/model_configs/${modelId}`;

    const headers = new Headers();
    headers.set('Accept', 'application/json');
    if (c.req.header('Cookie')) {
      headers.set('Cookie', c.req.header('Cookie'));
    } else if (c.env.CLAUDE_SESSION_TOKEN) {
      headers.set('Cookie', `sessionKey=${c.env.CLAUDE_SESSION_TOKEN}`);
    }

    const response = await fetch(claudeUrl, {
      method: 'GET',
      headers,
      timeout: 30000
    });

    if (!response.ok) {
      return c.json({
        error: 'Failed to fetch model configuration',
        message: `Claude.ai returned ${response.status}`,
        requestId
      }, response.status);
    }

    const modelConfig = await response.json();

    return c.json({
      ...modelConfig,
      _meta: {
        requestId,
        retrievedAt: new Date().toISOString(),
        modelId
      }
    });

  } catch (error) {
    ProxyLogger.error('Model config error', {
      requestId,
      orgId,
      modelId,
      error: error instanceof Error ? error.message : 'Unknown'
    });
    return c.json({
      error: 'Server error',
      requestId
    }, 500);
  }
});

// =============================================================================
// KB AUTOMATION ENDPOINTS (v4.0.0) - Complete Rewrite
// =============================================================================

// Helper Functions
// ----------------

// Calculate word count from content
function calculateWordCount(content: string): number {
  return content.trim().split(/\s+/).filter(word => word.length > 0).length;
}

// Calculate estimated read time (assuming 200 words per minute)
function calculateReadTime(wordCount: number): number {
  return Math.ceil(wordCount / 200);
}

// Perform full-text search across documents
function performFullTextSearch(query: string, documents: any[]): any[] {
  const lowerQuery = query.toLowerCase();
  return documents.filter(doc => {
    const searchableText = `${doc.file_name} ${doc.title || ''} ${doc.content} ${doc.description || ''}`.toLowerCase();
    return searchableText.includes(lowerQuery);
  });
}

// Create document snapshot for version history
function createDocumentSnapshot(doc: any, changes: string, createdBy: string): any {
  return {
    version_number: (doc.version_number || 1) + 1,
    created_at: new Date().toISOString(),
    created_by: createdBy,
    changes,
    previous_content: doc.content,
    previous_metadata: {
      title: doc.title,
      description: doc.description,
      tags: doc.tags,
      status: doc.status,
      category: doc.category
    }
  };
}

// Apply filters to document list
function applyFilters(documents: any[], filters: any): any[] {
  let filtered = [...documents];

  // Category filter
  if (filters.category) {
    filtered = filtered.filter(doc => doc.category === filters.category);
  }

  // Author filter
  if (filters.author) {
    filtered = filtered.filter(doc => doc.author === filters.author);
  }

  // Content type filter
  if (filters.content_type) {
    filtered = filtered.filter(doc => doc.content_type === filters.content_type);
  }

  // Language filter
  if (filters.language) {
    filtered = filtered.filter(doc => doc.language === filters.language);
  }

  // Date range filters
  if (filters.created_after) {
    const afterDate = new Date(filters.created_after);
    filtered = filtered.filter(doc => new Date(doc.created_at) >= afterDate);
  }

  if (filters.created_before) {
    const beforeDate = new Date(filters.created_before);
    filtered = filtered.filter(doc => new Date(doc.created_at) <= beforeDate);
  }

  if (filters.updated_after) {
    const afterDate = new Date(filters.updated_after);
    filtered = filtered.filter(doc => new Date(doc.updated_at) >= afterDate);
  }

  if (filters.updated_before) {
    const beforeDate = new Date(filters.updated_before);
    filtered = filtered.filter(doc => new Date(doc.updated_at) <= beforeDate);
  }

  // Search filter (full-text)
  if (filters.search) {
    filtered = performFullTextSearch(filters.search, filtered);
  }

  // Tags filter (multiple tags with OR logic)
  if (filters.tags) {
    const tagsArray = filters.tags.split(',').map((t: string) => t.trim());
    filtered = filtered.filter(doc =>
      doc.tags && doc.tags.some((tag: string) => tagsArray.includes(tag))
    );
  }

  // Status filter (multiple status values)
  if (filters.status) {
    const statusArray = filters.status.split(',').map((s: string) => s.trim());
    filtered = filtered.filter(doc => statusArray.includes(doc.status));
  }

  // Public/private filter
  if (filters.is_public !== undefined) {
    const isPublic = filters.is_public === 'true';
    filtered = filtered.filter(doc => doc.is_public === isPublic);
  }

  return filtered;
}

// Generate metadata caches (categories, tags, authors)
async function generateMetadataCaches(catalogStore: KVNamespace, documents: any[]): Promise<void> {
  const categories: Record<string, number> = {};
  const tags: Record<string, number> = {};
  const authors: Record<string, number> = {};

  for (const doc of documents) {
    // Count categories
    if (doc.category) {
      categories[doc.category] = (categories[doc.category] || 0) + 1;
    }

    // Count tags
    if (doc.tags && Array.isArray(doc.tags)) {
      for (const tag of doc.tags) {
        tags[tag] = (tags[tag] || 0) + 1;
      }
    }

    // Count authors
    if (doc.author) {
      authors[doc.author] = (authors[doc.author] || 0) + 1;
    }
  }

  // Store caches
  await catalogStore.put('kb:metadata:categories', JSON.stringify(categories));
  await catalogStore.put('kb:metadata:tags', JSON.stringify(tags));
  await catalogStore.put('kb:metadata:authors', JSON.stringify(authors));
}

// =============================================================================
// CORE CRUD OPERATIONS
// =============================================================================

// POST /kb/docs - Upload a new document (ENHANCED)
app.post('/kb/docs', async (c) => {
  try {
    const {
      file_name,
      content,
      title,
      description,
      author,
      created_by,
      content_type,
      language,
      is_public,
      parent_doc_uuid,
      related_docs,
      tags,
      status,
      category,
      priority,
      metadata
    } = await c.req.json();

    if (!file_name || !content) {
      return c.json({ error: 'file_name and content required' }, 400);
    }

    const docId = crypto.randomUUID();
    const wordCount = calculateWordCount(content);
    const readTime = calculateReadTime(wordCount);

    const doc = {
      uuid: docId,
      file_name,
      title: title || file_name,
      description: description || '',
      author: author || 'unknown',
      created_by: created_by || 'system',
      content,
      content_type: content_type || 'markdown',
      language: language || 'en',
      size: content.length,
      word_count: wordCount,
      read_time_minutes: readTime,
      is_public: is_public !== undefined ? is_public : false,
      parent_doc_uuid: parent_doc_uuid || null,
      related_docs: related_docs || [],
      version_number: 1,
      tags: tags || [],
      status: status || 'active',
      category: category || 'general',
      priority: priority || 'medium',
      metadata: metadata || {},
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    // Store document in CATALOG_STORE (KV)
    if (c.env.CATALOG_STORE) {
      const storageKey = `kb:doc:${docId}`;
      await c.env.CATALOG_STORE.put(storageKey, JSON.stringify(doc));

      // Add to index
      const indexKey = 'kb:docs:index';
      const existingIndex = await c.env.CATALOG_STORE.get(indexKey);
      const docIds = existingIndex ? JSON.parse(existingIndex) : [];
      if (!docIds.includes(docId)) {
        docIds.push(docId);
        await c.env.CATALOG_STORE.put(indexKey, JSON.stringify(docIds));
      }

      // Create initial version snapshot
      const versionKey = `kb:doc:${docId}:versions`;
      const initialVersion = {
        version_number: 1,
        created_at: doc.created_at,
        created_by: doc.created_by,
        changes: 'Initial version',
        content: doc.content
      };
      await c.env.CATALOG_STORE.put(versionKey, JSON.stringify([initialVersion]));

      // Update metadata caches
      const allDocs = await Promise.all(
        docIds.map(async (id: string) => {
          const docData = await c.env.CATALOG_STORE!.get(`kb:doc:${id}`);
          return docData ? JSON.parse(docData) : null;
        })
      );
      const validDocs = allDocs.filter(d => d !== null);
      await generateMetadataCaches(c.env.CATALOG_STORE, validDocs);

      ProxyLogger.info('KB document uploaded and persisted', {
        docId,
        fileName: file_name,
        size: doc.size,
        wordCount,
        readTime
      });
    } else {
      ProxyLogger.warn('CATALOG_STORE not available, document not persisted', { docId });
    }

    return c.json(doc, 201);
  } catch (error) {
    ProxyLogger.error('KB document upload failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Upload failed' }, 500);
  }
});

// GET /kb/docs - List documents with ENHANCED filtering
app.get('/kb/docs', async (c) => {
  try {
    const limit = parseInt(c.req.query('limit') || '10');
    const offset = parseInt(c.req.query('offset') || '0');
    const sort = c.req.query('sort') || 'created_at';
    const sortDir = c.req.query('sort_dir') || 'desc';

    // Collect all filter parameters
    const filters = {
      category: c.req.query('category'),
      author: c.req.query('author'),
      content_type: c.req.query('content_type'),
      language: c.req.query('language'),
      created_after: c.req.query('created_after'),
      created_before: c.req.query('created_before'),
      updated_after: c.req.query('updated_after'),
      updated_before: c.req.query('updated_before'),
      search: c.req.query('search'),
      tags: c.req.query('tags'),
      status: c.req.query('status'),
      is_public: c.req.query('is_public')
    };

    ProxyLogger.info('KB documents listed', { limit, offset, sort, filters });

    let items: any[] = [];

    // Retrieve documents from CATALOG_STORE (KV)
    if (c.env.CATALOG_STORE) {
      const indexKey = 'kb:docs:index';
      const existingIndex = await c.env.CATALOG_STORE.get(indexKey);
      const docIds = existingIndex ? JSON.parse(existingIndex) : [];

      // Fetch all documents
      for (const docId of docIds) {
        const storageKey = `kb:doc:${docId}`;
        const docData = await c.env.CATALOG_STORE.get(storageKey);
        if (docData) {
          const doc = JSON.parse(docData);
          // Remove content from list view to reduce payload
          const { content, ...docWithoutContent } = doc;
          items.push(docWithoutContent);
        }
      }

      // Apply filters
      items = applyFilters(items, filters);

      // Apply sorting
      items.sort((a, b) => {
        const aVal = a[sort] || '';
        const bVal = b[sort] || '';
        const comparison = aVal < bVal ? -1 : aVal > bVal ? 1 : 0;
        return sortDir === 'asc' ? comparison : -comparison;
      });
    }

    // Apply pagination
    const total = items.length;
    const paginatedItems = items.slice(offset, offset + limit);

    return c.json({
      items: paginatedItems,
      total,
      limit,
      offset,
      applied_filters: filters,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    ProxyLogger.error('KB documents list failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'List failed' }, 500);
  }
});

// GET /kb/docs/:uuid - Retrieve single document with full content (NEW)
app.get('/kb/docs/:uuid', async (c) => {
  try {
    const uuid = c.req.param('uuid');

    if (!c.env.CATALOG_STORE) {
      return c.json({ error: 'Storage not available' }, 503);
    }

    const storageKey = `kb:doc:${uuid}`;
    const docData = await c.env.CATALOG_STORE.get(storageKey);

    if (!docData) {
      return c.json({ error: 'Document not found' }, 404);
    }

    const doc = JSON.parse(docData);
    ProxyLogger.info('KB document retrieved', { uuid, size: doc.size });

    return c.json(doc);
  } catch (error) {
    ProxyLogger.error('KB document retrieval failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Retrieval failed' }, 500);
  }
});

// GET /kb/docs/:uuid/preview - Get content preview (NEW)
app.get('/kb/docs/:uuid/preview', async (c) => {
  try {
    const uuid = c.req.param('uuid');

    if (!c.env.CATALOG_STORE) {
      return c.json({ error: 'Storage not available' }, 503);
    }

    const storageKey = `kb:doc:${uuid}`;
    const docData = await c.env.CATALOG_STORE.get(storageKey);

    if (!docData) {
      return c.json({ error: 'Document not found' }, 404);
    }

    const doc = JSON.parse(docData);
    const preview = doc.content.substring(0, 500);

    ProxyLogger.info('KB document preview retrieved', { uuid });

    return c.json({
      uuid: doc.uuid,
      file_name: doc.file_name,
      title: doc.title,
      description: doc.description,
      preview,
      full_size: doc.size,
      word_count: doc.word_count,
      read_time_minutes: doc.read_time_minutes,
      category: doc.category,
      tags: doc.tags,
      status: doc.status,
      created_at: doc.created_at,
      updated_at: doc.updated_at
    });
  } catch (error) {
    ProxyLogger.error('KB document preview failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Preview failed' }, 500);
  }
});

// DELETE /kb/docs/:uuid - Delete document (ENHANCED with actual deletion)
app.delete('/kb/docs/:uuid', async (c) => {
  try {
    const uuid = c.req.param('uuid');
    const softDelete = c.req.query('soft') === 'true';

    if (!c.env.CATALOG_STORE) {
      return c.json({ error: 'Storage not available' }, 503);
    }

    const storageKey = `kb:doc:${uuid}`;
    const docData = await c.env.CATALOG_STORE.get(storageKey);

    if (!docData) {
      return c.json({ error: 'Document not found' }, 404);
    }

    if (softDelete) {
      // Soft delete: Update status to 'deleted'
      const doc = JSON.parse(docData);
      doc.status = 'deleted';
      doc.deleted_at = new Date().toISOString();
      await c.env.CATALOG_STORE.put(storageKey, JSON.stringify(doc));
      ProxyLogger.info('KB document soft deleted', { uuid });
    } else {
      // Hard delete: Remove from storage
      await c.env.CATALOG_STORE.delete(storageKey);
      await c.env.CATALOG_STORE.delete(`kb:doc:${uuid}:versions`);

      // Remove from index
      const indexKey = 'kb:docs:index';
      const existingIndex = await c.env.CATALOG_STORE.get(indexKey);
      const docIds = existingIndex ? JSON.parse(existingIndex) : [];
      const newDocIds = docIds.filter((id: string) => id !== uuid);
      await c.env.CATALOG_STORE.put(indexKey, JSON.stringify(newDocIds));

      ProxyLogger.info('KB document hard deleted', { uuid });
    }

    return c.json({
      uuid,
      deleted_at: new Date().toISOString(),
      soft_delete: softDelete,
      status: 'deleted'
    });
  } catch (error) {
    ProxyLogger.error('KB document deletion failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Delete failed' }, 500);
  }
});

// POST /kb/docs/append - Append content to existing document (FIXED - now persists)
app.post('/kb/docs/append', async (c) => {
  try {
    const { doc_uuid, content, separator, append_metadata, created_by } = await c.req.json();

    if (!doc_uuid || !content) {
      return c.json({ error: 'doc_uuid and content required' }, 400);
    }

    if (!c.env.CATALOG_STORE) {
      return c.json({ error: 'Storage not available' }, 503);
    }

    const storageKey = `kb:doc:${doc_uuid}`;
    const docData = await c.env.CATALOG_STORE.get(storageKey);

    if (!docData) {
      return c.json({ error: 'Document not found' }, 404);
    }

    const doc = JSON.parse(docData);
    const sep = separator || '\n---\n';

    // Append content
    doc.content += sep + content;
    doc.size = doc.content.length;
    doc.word_count = calculateWordCount(doc.content);
    doc.read_time_minutes = calculateReadTime(doc.word_count);
    doc.updated_at = new Date().toISOString();

    // Save updated document
    await c.env.CATALOG_STORE.put(storageKey, JSON.stringify(doc));

    // Create version snapshot
    const versionKey = `kb:doc:${doc_uuid}:versions`;
    const versionsData = await c.env.CATALOG_STORE.get(versionKey);
    const versions = versionsData ? JSON.parse(versionsData) : [];
    const newVersion = createDocumentSnapshot(doc, 'Content appended', created_by || 'system');
    versions.push(newVersion);
    await c.env.CATALOG_STORE.put(versionKey, JSON.stringify(versions));

    ProxyLogger.info('KB document appended and persisted', {
      docId: doc_uuid,
      contentSize: content.length,
      newSize: doc.size
    });

    return c.json({
      uuid: doc_uuid,
      appended_at: doc.updated_at,
      separator: sep,
      content_size: content.length,
      new_total_size: doc.size,
      version_number: newVersion.version_number,
      status: 'appended'
    });
  } catch (error) {
    ProxyLogger.error('KB document append failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Append failed' }, 500);
  }
});

// POST /kb/docs/append-section - Append a markdown section to document (FIXED - now persists)
app.post('/kb/docs/append-section', async (c) => {
  try {
    const { doc_uuid, section_title, content, insert_before, created_by } = await c.req.json();

    if (!doc_uuid || !section_title || !content) {
      return c.json({ error: 'doc_uuid, section_title, and content required' }, 400);
    }

    if (!c.env.CATALOG_STORE) {
      return c.json({ error: 'Storage not available' }, 503);
    }

    const storageKey = `kb:doc:${doc_uuid}`;
    const docData = await c.env.CATALOG_STORE.get(storageKey);

    if (!docData) {
      return c.json({ error: 'Document not found' }, 404);
    }

    const doc = JSON.parse(docData);
    const section = `\n\n${section_title}\n\n${content}`;

    if (insert_before) {
      // Insert before specified section
      const insertIndex = doc.content.indexOf(insert_before);
      if (insertIndex !== -1) {
        doc.content = doc.content.slice(0, insertIndex) + section + '\n\n' + doc.content.slice(insertIndex);
      } else {
        doc.content += section;
      }
    } else {
      // Append to end
      doc.content += section;
    }

    doc.size = doc.content.length;
    doc.word_count = calculateWordCount(doc.content);
    doc.read_time_minutes = calculateReadTime(doc.word_count);
    doc.updated_at = new Date().toISOString();

    // Save updated document
    await c.env.CATALOG_STORE.put(storageKey, JSON.stringify(doc));

    // Create version snapshot
    const versionKey = `kb:doc:${doc_uuid}:versions`;
    const versionsData = await c.env.CATALOG_STORE.get(versionKey);
    const versions = versionsData ? JSON.parse(versionsData) : [];
    const newVersion = createDocumentSnapshot(doc, `Section added: ${section_title}`, created_by || 'system');
    versions.push(newVersion);
    await c.env.CATALOG_STORE.put(versionKey, JSON.stringify(versions));

    ProxyLogger.info('KB section appended and persisted', { docId: doc_uuid, sectionTitle: section_title });

    return c.json({
      uuid: doc_uuid,
      section_title,
      appended_at: doc.updated_at,
      insert_before: insert_before || null,
      new_size: doc.size,
      version_number: newVersion.version_number,
      status: 'section_appended'
    });
  } catch (error) {
    ProxyLogger.error('KB section append failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Section append failed' }, 500);
  }
});

// PATCH /kb/docs/:uuid/section - Update a specific markdown section (FIXED - now persists)
app.patch('/kb/docs/:uuid/section', async (c) => {
  try {
    const uuid = c.req.param('uuid');
    const { section_title, new_content, created_by } = await c.req.json();

    if (!section_title || !new_content) {
      return c.json({ error: 'section_title and new_content required' }, 400);
    }

    if (!c.env.CATALOG_STORE) {
      return c.json({ error: 'Storage not available' }, 503);
    }

    const storageKey = `kb:doc:${uuid}`;
    const docData = await c.env.CATALOG_STORE.get(storageKey);

    if (!docData) {
      return c.json({ error: 'Document not found' }, 404);
    }

    const doc = JSON.parse(docData);

    // Find and replace section
    const sectionRegex = new RegExp(`(${section_title}[^#]*?)(?=##|$)`, 's');
    const match = doc.content.match(sectionRegex);

    if (!match) {
      return c.json({ error: 'Section not found' }, 404);
    }

    doc.content = doc.content.replace(sectionRegex, `${section_title}\n\n${new_content}\n\n`);
    doc.size = doc.content.length;
    doc.word_count = calculateWordCount(doc.content);
    doc.read_time_minutes = calculateReadTime(doc.word_count);
    doc.updated_at = new Date().toISOString();

    // Save updated document
    await c.env.CATALOG_STORE.put(storageKey, JSON.stringify(doc));

    // Create version snapshot
    const versionKey = `kb:doc:${uuid}:versions`;
    const versionsData = await c.env.CATALOG_STORE.get(versionKey);
    const versions = versionsData ? JSON.parse(versionsData) : [];
    const newVersion = createDocumentSnapshot(doc, `Section updated: ${section_title}`, created_by || 'system');
    versions.push(newVersion);
    await c.env.CATALOG_STORE.put(versionKey, JSON.stringify(versions));

    ProxyLogger.info('KB section updated and persisted', { docId: uuid, sectionTitle: section_title });

    return c.json({
      uuid,
      section_title,
      updated_at: doc.updated_at,
      new_size: doc.size,
      version_number: newVersion.version_number,
      status: 'section_updated'
    });
  } catch (error) {
    ProxyLogger.error('KB section update failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Section update failed' }, 500);
  }
});

// PATCH /kb/docs/:uuid - Update document metadata (FIXED - now persists)
app.patch('/kb/docs/:uuid', async (c) => {
  try {
    const uuid = c.req.param('uuid');
    const updates = await c.req.json();

    if (!c.env.CATALOG_STORE) {
      return c.json({ error: 'Storage not available' }, 503);
    }

    const storageKey = `kb:doc:${uuid}`;
    const docData = await c.env.CATALOG_STORE.get(storageKey);

    if (!docData) {
      return c.json({ error: 'Document not found' }, 404);
    }

    const doc = JSON.parse(docData);

    // Apply updates
    const allowedUpdates = [
      'title', 'description', 'author', 'content_type', 'language',
      'is_public', 'parent_doc_uuid', 'related_docs', 'tags',
      'status', 'category', 'priority', 'metadata'
    ];

    const appliedUpdates: any = {};
    for (const key of allowedUpdates) {
      if (updates[key] !== undefined) {
        doc[key] = updates[key];
        appliedUpdates[key] = updates[key];
      }
    }

    doc.updated_at = new Date().toISOString();

    // Save updated document
    await c.env.CATALOG_STORE.put(storageKey, JSON.stringify(doc));

    // Create version snapshot
    const versionKey = `kb:doc:${uuid}:versions`;
    const versionsData = await c.env.CATALOG_STORE.get(versionKey);
    const versions = versionsData ? JSON.parse(versionsData) : [];
    const changesList = Object.keys(appliedUpdates).join(', ');
    const newVersion = createDocumentSnapshot(doc, `Metadata updated: ${changesList}`, updates.created_by || 'system');
    versions.push(newVersion);
    await c.env.CATALOG_STORE.put(versionKey, JSON.stringify(versions));

    ProxyLogger.info('KB document metadata updated and persisted', { docId: uuid, updates: appliedUpdates });

    return c.json({
      uuid,
      updated_at: doc.updated_at,
      updates: appliedUpdates,
      version_number: newVersion.version_number,
      status: 'updated'
    });
  } catch (error) {
    ProxyLogger.error('KB document update failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Update failed' }, 500);
  }
});

// GET /kb/docs/find - Find document by name
app.get('/kb/docs/find', async (c) => {
  try {
    const name = c.req.query('name');
    const exact = c.req.query('exact') === 'true';
    const caseSensitive = c.req.query('case_sensitive') === 'true';

    if (!name) {
      return c.json({ error: 'name parameter required' }, 400);
    }

    ProxyLogger.info('KB document searched', { name, exact, caseSensitive });

    return c.json({
      query: name,
      exact,
      case_sensitive: caseSensitive,
      results: []
    });
  } catch (error) {
    return c.json({ error: 'Search failed' }, 500);
  }
});

// GET /kb/catalog - Get complete catalog
app.get('/kb/catalog', async (c) => {
  try {
    const includeHistory = c.req.query('include_history') === 'true';
    const includeMetadata = c.req.query('include_metadata') === 'true';

    ProxyLogger.info('KB catalog retrieved', { includeHistory, includeMetadata });

    return c.json({
      catalog: [],
      total_documents: 0,
      include_history: includeHistory,
      include_metadata: includeMetadata,
      retrieved_at: new Date().toISOString()
    });
  } catch (error) {
    return c.json({ error: 'Catalog retrieval failed' }, 500);
  }
});

// GET /kb/catalog/stats - Get catalog statistics
app.get('/kb/catalog/stats', async (c) => {
  try {
    ProxyLogger.info('KB catalog stats retrieved');

    return c.json({
      total_documents: 0,
      total_size: 0,
      by_category: {},
      by_tag: {},
      by_status: {},
      retrieved_at: new Date().toISOString()
    });
  } catch (error) {
    return c.json({ error: 'Stats retrieval failed' }, 500);
  }
});

// POST /kb/catalog/categorize - Bulk categorize documents
app.post('/kb/catalog/categorize', async (c) => {
  try {
    const { doc_uuids, category } = await c.req.json();

    if (!doc_uuids || !category) {
      return c.json({ error: 'doc_uuids and category required' }, 400);
    }

    ProxyLogger.info('KB documents categorized', { count: doc_uuids.length, category });

    return c.json({
      categorized: doc_uuids.length,
      category,
      status: 'categorized'
    });
  } catch (error) {
    return c.json({ error: 'Categorization failed' }, 500);
  }
});

// POST /kb/catalog/tag - Bulk tag documents
app.post('/kb/catalog/tag', async (c) => {
  try {
    const { doc_uuids, tags } = await c.req.json();

    if (!doc_uuids || !tags) {
      return c.json({ error: 'doc_uuids and tags required' }, 400);
    }

    ProxyLogger.info('KB documents tagged', { count: doc_uuids.length, tags });

    return c.json({
      tagged: doc_uuids.length,
      tags,
      status: 'tagged'
    });
  } catch (error) {
    return c.json({ error: 'Tagging failed' }, 500);
  }
});

// POST /kb/version - Create version snapshot
app.post('/kb/version', async (c) => {
  try {
    const { doc_uuid, label } = await c.req.json();

    if (!doc_uuid) {
      return c.json({ error: 'doc_uuid required' }, 400);
    }

    const versionId = crypto.randomUUID();
    ProxyLogger.info('KB version created', { docId: doc_uuid, label });

    return c.json({
      version_id: versionId,
      doc_uuid,
      label: label || 'snapshot',
      created_at: new Date().toISOString()
    });
  } catch (error) {
    return c.json({ error: 'Version creation failed' }, 500);
  }
});

// GET /kb/version/:uuid - List versions
app.get('/kb/version/:uuid', async (c) => {
  try {
    const uuid = c.req.param('uuid');

    ProxyLogger.info('KB versions listed', { docId: uuid });

    return c.json({
      doc_uuid: uuid,
      versions: [],
      total: 0
    });
  } catch (error) {
    return c.json({ error: 'Version listing failed' }, 500);
  }
});

// =============================================================================
// SEARCH & DISCOVERY ENDPOINTS
// =============================================================================

// GET /kb/search - Full-text search (NEW)
app.get('/kb/search', async (c) => {
  try {
    const query = c.req.query('query');
    const fields = c.req.query('fields') || 'content,file_name,title,description';
    const limit = parseInt(c.req.query('limit') || '20');

    if (!query) {
      return c.json({ error: 'query parameter required' }, 400);
    }

    if (!c.env.CATALOG_STORE) {
      return c.json({ error: 'Storage not available' }, 503);
    }

    const indexKey = 'kb:docs:index';
    const existingIndex = await c.env.CATALOG_STORE.get(indexKey);
    const docIds = existingIndex ? JSON.parse(existingIndex) : [];

    // Fetch all documents
    const allDocs: any[] = [];
    for (const docId of docIds) {
      const docData = await c.env.CATALOG_STORE.get(`kb:doc:${docId}`);
      if (docData) {
        allDocs.push(JSON.parse(docData));
      }
    }

    // Perform search
    const results = performFullTextSearch(query, allDocs);
    const limitedResults = results.slice(0, limit);

    ProxyLogger.info('KB search completed', { query, resultsCount: results.length });

    return c.json({
      query,
      fields: fields.split(','),
      results: limitedResults.map(doc => ({
        uuid: doc.uuid,
        file_name: doc.file_name,
        title: doc.title,
        description: doc.description,
        category: doc.category,
        tags: doc.tags,
        created_at: doc.created_at,
        updated_at: doc.updated_at
      })),
      total: results.length,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    ProxyLogger.error('KB search failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Search failed' }, 500);
  }
});

// GET /kb/categories - List all categories (NEW)
app.get('/kb/categories', async (c) => {
  try {
    if (!c.env.CATALOG_STORE) {
      return c.json({ error: 'Storage not available' }, 503);
    }

    const cachedData = await c.env.CATALOG_STORE.get('kb:metadata:categories');
    const categories = cachedData ? JSON.parse(cachedData) : {};

    ProxyLogger.info('KB categories listed', { count: Object.keys(categories).length });

    return c.json({
      categories: Object.entries(categories).map(([name, count]) => ({ name, count })),
      total: Object.keys(categories).length,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    ProxyLogger.error('KB categories list failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Categories listing failed' }, 500);
  }
});

// GET /kb/tags - List all tags (NEW)
app.get('/kb/tags', async (c) => {
  try {
    if (!c.env.CATALOG_STORE) {
      return c.json({ error: 'Storage not available' }, 503);
    }

    const cachedData = await c.env.CATALOG_STORE.get('kb:metadata:tags');
    const tags = cachedData ? JSON.parse(cachedData) : {};

    ProxyLogger.info('KB tags listed', { count: Object.keys(tags).length });

    return c.json({
      tags: Object.entries(tags).map(([name, count]) => ({ name, count })),
      total: Object.keys(tags).length,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    ProxyLogger.error('KB tags list failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Tags listing failed' }, 500);
  }
});

// GET /kb/authors - List all authors (NEW)
app.get('/kb/authors', async (c) => {
  try {
    if (!c.env.CATALOG_STORE) {
      return c.json({ error: 'Storage not available' }, 503);
    }

    const cachedData = await c.env.CATALOG_STORE.get('kb:metadata:authors');
    const authors = cachedData ? JSON.parse(cachedData) : {};

    ProxyLogger.info('KB authors listed', { count: Object.keys(authors).length });

    return c.json({
      authors: Object.entries(authors).map(([name, count]) => ({ name, count })),
      total: Object.keys(authors).length,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    ProxyLogger.error('KB authors list failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Authors listing failed' }, 500);
  }
});

// GET /kb/stats - Overall statistics (NEW)
app.get('/kb/stats', async (c) => {
  try {
    if (!c.env.CATALOG_STORE) {
      return c.json({ error: 'Storage not available' }, 503);
    }

    const indexKey = 'kb:docs:index';
    const existingIndex = await c.env.CATALOG_STORE.get(indexKey);
    const docIds = existingIndex ? JSON.parse(existingIndex) : [];

    // Fetch all documents for stats
    let totalSize = 0;
    const byCategory: Record<string, number> = {};
    const byStatus: Record<string, number> = {};
    const byContentType: Record<string, number> = {};

    for (const docId of docIds) {
      const docData = await c.env.CATALOG_STORE.get(`kb:doc:${docId}`);
      if (docData) {
        const doc = JSON.parse(docData);
        totalSize += doc.size || 0;
        byCategory[doc.category] = (byCategory[doc.category] || 0) + 1;
        byStatus[doc.status] = (byStatus[doc.status] || 0) + 1;
        byContentType[doc.content_type] = (byContentType[doc.content_type] || 0) + 1;
      }
    }

    ProxyLogger.info('KB stats retrieved', { totalDocs: docIds.length, totalSize });

    return c.json({
      total_documents: docIds.length,
      total_size: totalSize,
      total_size_mb: (totalSize / (1024 * 1024)).toFixed(2),
      by_category: byCategory,
      by_status: byStatus,
      by_content_type: byContentType,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    ProxyLogger.error('KB stats retrieval failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Stats retrieval failed' }, 500);
  }
});

// =============================================================================
// BULK OPERATIONS
// =============================================================================

// POST /kb/docs/batch - Upload multiple documents (NEW)
app.post('/kb/docs/batch', async (c) => {
  try {
    const { documents } = await c.req.json();

    if (!documents || !Array.isArray(documents)) {
      return c.json({ error: 'documents array required' }, 400);
    }

    if (!c.env.CATALOG_STORE) {
      return c.json({ error: 'Storage not available' }, 503);
    }

    const results: any[] = [];
    const errors: any[] = [];

    for (const docData of documents) {
      try {
        const { file_name, content } = docData;
        if (!file_name || !content) {
          errors.push({ file_name, error: 'file_name and content required' });
          continue;
        }

        const docId = crypto.randomUUID();
        const wordCount = calculateWordCount(content);
        const readTime = calculateReadTime(wordCount);

        const doc = {
          uuid: docId,
          file_name,
          title: docData.title || file_name,
          description: docData.description || '',
          author: docData.author || 'unknown',
          created_by: docData.created_by || 'batch_import',
          content,
          content_type: docData.content_type || 'markdown',
          language: docData.language || 'en',
          size: content.length,
          word_count: wordCount,
          read_time_minutes: readTime,
          is_public: docData.is_public !== undefined ? docData.is_public : false,
          parent_doc_uuid: docData.parent_doc_uuid || null,
          related_docs: docData.related_docs || [],
          version_number: 1,
          tags: docData.tags || [],
          status: docData.status || 'active',
          category: docData.category || 'general',
          priority: docData.priority || 'medium',
          metadata: docData.metadata || {},
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        };

        await c.env.CATALOG_STORE.put(`kb:doc:${docId}`, JSON.stringify(doc));
        results.push({ uuid: docId, file_name, status: 'created' });
      } catch (error) {
        errors.push({ file_name: docData.file_name, error: error instanceof Error ? error.message : 'Unknown' });
      }
    }

    // Update index
    const indexKey = 'kb:docs:index';
    const existingIndex = await c.env.CATALOG_STORE.get(indexKey);
    const docIds = existingIndex ? JSON.parse(existingIndex) : [];
    const newDocIds = results.map(r => r.uuid);
    await c.env.CATALOG_STORE.put(indexKey, JSON.stringify([...docIds, ...newDocIds]));

    ProxyLogger.info('KB batch upload completed', { total: documents.length, successful: results.length, failed: errors.length });

    return c.json({
      processed: documents.length,
      successful: results.length,
      failed: errors.length,
      results,
      errors,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    ProxyLogger.error('KB batch upload failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Batch upload failed' }, 500);
  }
});

// DELETE /kb/docs/batch - Delete multiple documents (NEW)
app.delete('/kb/docs/batch', async (c) => {
  try {
    const { doc_uuids } = await c.req.json();

    if (!doc_uuids || !Array.isArray(doc_uuids)) {
      return c.json({ error: 'doc_uuids array required' }, 400);
    }

    if (!c.env.CATALOG_STORE) {
      return c.json({ error: 'Storage not available' }, 503);
    }

    const results: any[] = [];
    const errors: any[] = [];

    for (const uuid of doc_uuids) {
      try {
        await c.env.CATALOG_STORE.delete(`kb:doc:${uuid}`);
        await c.env.CATALOG_STORE.delete(`kb:doc:${uuid}:versions`);
        results.push({ uuid, status: 'deleted' });
      } catch (error) {
        errors.push({ uuid, error: error instanceof Error ? error.message : 'Unknown' });
      }
    }

    // Update index
    const indexKey = 'kb:docs:index';
    const existingIndex = await c.env.CATALOG_STORE.get(indexKey);
    const docIds = existingIndex ? JSON.parse(existingIndex) : [];
    const remainingIds = docIds.filter((id: string) => !doc_uuids.includes(id));
    await c.env.CATALOG_STORE.put(indexKey, JSON.stringify(remainingIds));

    ProxyLogger.info('KB batch delete completed', { total: doc_uuids.length, successful: results.length, failed: errors.length });

    return c.json({
      processed: doc_uuids.length,
      deleted: results.length,
      failed: errors.length,
      results,
      errors,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    ProxyLogger.error('KB batch delete failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Batch delete failed' }, 500);
  }
});

// PATCH /kb/docs/batch - Update multiple documents (NEW)
app.patch('/kb/docs/batch', async (c) => {
  try {
    const { updates } = await c.req.json();

    if (!updates || !Array.isArray(updates)) {
      return c.json({ error: 'updates array required (each with uuid and fields to update)' }, 400);
    }

    if (!c.env.CATALOG_STORE) {
      return c.json({ error: 'Storage not available' }, 503);
    }

    const results: any[] = [];
    const errors: any[] = [];

    for (const updateData of updates) {
      try {
        const { uuid, ...fields } = updateData;
        if (!uuid) {
          errors.push({ update: updateData, error: 'uuid required' });
          continue;
        }

        const docData = await c.env.CATALOG_STORE.get(`kb:doc:${uuid}`);
        if (!docData) {
          errors.push({ uuid, error: 'Document not found' });
          continue;
        }

        const doc = JSON.parse(docData);

        // Apply updates
        const allowedUpdates = [
          'title', 'description', 'author', 'content_type', 'language',
          'is_public', 'parent_doc_uuid', 'related_docs', 'tags',
          'status', 'category', 'priority', 'metadata'
        ];

        for (const key of allowedUpdates) {
          if (fields[key] !== undefined) {
            doc[key] = fields[key];
          }
        }

        doc.updated_at = new Date().toISOString();
        await c.env.CATALOG_STORE.put(`kb:doc:${uuid}`, JSON.stringify(doc));

        results.push({ uuid, status: 'updated' });
      } catch (error) {
        errors.push({ uuid: updateData.uuid, error: error instanceof Error ? error.message : 'Unknown' });
      }
    }

    ProxyLogger.info('KB batch update completed', { total: updates.length, successful: results.length, failed: errors.length });

    return c.json({
      processed: updates.length,
      updated: results.length,
      failed: errors.length,
      results,
      errors,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    ProxyLogger.error('KB batch update failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Batch update failed' }, 500);
  }
});

// =============================================================================
// VERSION CONTROL
// =============================================================================

// GET /kb/docs/:uuid/versions - List revision history (NEW)
app.get('/kb/docs/:uuid/versions', async (c) => {
  try {
    const uuid = c.req.param('uuid');

    if (!c.env.CATALOG_STORE) {
      return c.json({ error: 'Storage not available' }, 503);
    }

    const versionKey = `kb:doc:${uuid}:versions`;
    const versionsData = await c.env.CATALOG_STORE.get(versionKey);

    if (!versionsData) {
      return c.json({ error: 'No versions found' }, 404);
    }

    const versions = JSON.parse(versionsData);

    ProxyLogger.info('KB document versions listed', { uuid, count: versions.length });

    return c.json({
      doc_uuid: uuid,
      versions,
      total: versions.length,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    ProxyLogger.error('KB versions list failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Version listing failed' }, 500);
  }
});

// GET /kb/docs/:uuid/versions/:version_number - Get specific version (NEW)
app.get('/kb/docs/:uuid/versions/:version_number', async (c) => {
  try {
    const uuid = c.req.param('uuid');
    const versionNumber = parseInt(c.req.param('version_number'));

    if (!c.env.CATALOG_STORE) {
      return c.json({ error: 'Storage not available' }, 503);
    }

    const versionKey = `kb:doc:${uuid}:versions`;
    const versionsData = await c.env.CATALOG_STORE.get(versionKey);

    if (!versionsData) {
      return c.json({ error: 'No versions found' }, 404);
    }

    const versions = JSON.parse(versionsData);
    const version = versions.find((v: any) => v.version_number === versionNumber);

    if (!version) {
      return c.json({ error: 'Version not found' }, 404);
    }

    ProxyLogger.info('KB document version retrieved', { uuid, versionNumber });

    return c.json(version);
  } catch (error) {
    ProxyLogger.error('KB version retrieval failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Version retrieval failed' }, 500);
  }
});

// POST /kb/docs/:uuid/restore - Restore previous version (NEW)
app.post('/kb/docs/:uuid/restore', async (c) => {
  try {
    const uuid = c.req.param('uuid');
    const { version_number, created_by } = await c.req.json();

    if (!version_number) {
      return c.json({ error: 'version_number required' }, 400);
    }

    if (!c.env.CATALOG_STORE) {
      return c.json({ error: 'Storage not available' }, 503);
    }

    const versionKey = `kb:doc:${uuid}:versions`;
    const versionsData = await c.env.CATALOG_STORE.get(versionKey);

    if (!versionsData) {
      return c.json({ error: 'No versions found' }, 404);
    }

    const versions = JSON.parse(versionsData);
    const targetVersion = versions.find((v: any) => v.version_number === version_number);

    if (!targetVersion) {
      return c.json({ error: 'Version not found' }, 404);
    }

    // Get current document
    const docData = await c.env.CATALOG_STORE.get(`kb:doc:${uuid}`);
    if (!docData) {
      return c.json({ error: 'Document not found' }, 404);
    }

    const doc = JSON.parse(docData);

    // Create snapshot of current state before restore
    const preRestoreSnapshot = createDocumentSnapshot(doc, `Pre-restore snapshot before reverting to v${version_number}`, created_by || 'system');
    versions.push(preRestoreSnapshot);

    // Restore content and metadata from target version
    doc.content = targetVersion.previous_content || targetVersion.content;
    if (targetVersion.previous_metadata) {
      doc.title = targetVersion.previous_metadata.title;
      doc.description = targetVersion.previous_metadata.description;
      doc.tags = targetVersion.previous_metadata.tags;
      doc.status = targetVersion.previous_metadata.status;
      doc.category = targetVersion.previous_metadata.category;
    }

    doc.size = doc.content.length;
    doc.word_count = calculateWordCount(doc.content);
    doc.read_time_minutes = calculateReadTime(doc.word_count);
    doc.version_number = preRestoreSnapshot.version_number + 1;
    doc.updated_at = new Date().toISOString();

    // Save restored document
    await c.env.CATALOG_STORE.put(`kb:doc:${uuid}`, JSON.stringify(doc));

    // Create new version for the restore
    const restoreSnapshot = createDocumentSnapshot(doc, `Restored to version ${version_number}`, created_by || 'system');
    versions.push(restoreSnapshot);
    await c.env.CATALOG_STORE.put(versionKey, JSON.stringify(versions));

    ProxyLogger.info('KB document restored', { uuid, targetVersion: version_number, newVersion: restoreSnapshot.version_number });

    return c.json({
      uuid,
      restored_from_version: version_number,
      new_version_number: restoreSnapshot.version_number,
      restored_at: doc.updated_at,
      status: 'restored'
    });
  } catch (error) {
    ProxyLogger.error('KB document restore failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Restore failed' }, 500);
  }
});

// =============================================================================
// ADVANCED OPERATIONS
// =============================================================================

// POST /kb/docs/:uuid/duplicate - Clone document (NEW)
app.post('/kb/docs/:uuid/duplicate', async (c) => {
  try {
    const uuid = c.req.param('uuid');
    const { new_file_name, created_by } = await c.req.json();

    if (!c.env.CATALOG_STORE) {
      return c.json({ error: 'Storage not available' }, 503);
    }

    const docData = await c.env.CATALOG_STORE.get(`kb:doc:${uuid}`);
    if (!docData) {
      return c.json({ error: 'Document not found' }, 404);
    }

    const originalDoc = JSON.parse(docData);
    const newUuid = crypto.randomUUID();

    const duplicatedDoc = {
      ...originalDoc,
      uuid: newUuid,
      file_name: new_file_name || `${originalDoc.file_name}_copy`,
      title: `${originalDoc.title} (Copy)`,
      created_by: created_by || 'system',
      version_number: 1,
      parent_doc_uuid: uuid,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    await c.env.CATALOG_STORE.put(`kb:doc:${newUuid}`, JSON.stringify(duplicatedDoc));

    // Update index
    const indexKey = 'kb:docs:index';
    const existingIndex = await c.env.CATALOG_STORE.get(indexKey);
    const docIds = existingIndex ? JSON.parse(existingIndex) : [];
    docIds.push(newUuid);
    await c.env.CATALOG_STORE.put(indexKey, JSON.stringify(docIds));

    // Create initial version
    const versionKey = `kb:doc:${newUuid}:versions`;
    const initialVersion = {
      version_number: 1,
      created_at: duplicatedDoc.created_at,
      created_by: duplicatedDoc.created_by,
      changes: `Duplicated from ${uuid}`,
      content: duplicatedDoc.content
    };
    await c.env.CATALOG_STORE.put(versionKey, JSON.stringify([initialVersion]));

    ProxyLogger.info('KB document duplicated', { originalUuid: uuid, newUuid });

    return c.json({
      original_uuid: uuid,
      new_uuid: newUuid,
      file_name: duplicatedDoc.file_name,
      duplicated_at: duplicatedDoc.created_at,
      status: 'duplicated'
    });
  } catch (error) {
    ProxyLogger.error('KB document duplication failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Duplication failed' }, 500);
  }
});

// GET /kb/docs/:uuid/export - Export document (NEW)
app.get('/kb/docs/:uuid/export', async (c) => {
  try {
    const uuid = c.req.param('uuid');
    const format = c.req.query('format') || 'json';

    if (!c.env.CATALOG_STORE) {
      return c.json({ error: 'Storage not available' }, 503);
    }

    const docData = await c.env.CATALOG_STORE.get(`kb:doc:${uuid}`);
    if (!docData) {
      return c.json({ error: 'Document not found' }, 404);
    }

    const doc = JSON.parse(docData);

    if (format === 'markdown') {
      const markdown = `# ${doc.title}\n\n**Author:** ${doc.author}\n**Created:** ${doc.created_at}\n**Category:** ${doc.category}\n**Tags:** ${doc.tags.join(', ')}\n\n---\n\n${doc.content}`;
      return new Response(markdown, {
        headers: {
          'Content-Type': 'text/markdown',
          'Content-Disposition': `attachment; filename="${doc.file_name}"`
        }
      });
    } else if (format === 'html') {
      const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>${doc.title}</title>
</head>
<body>
  <h1>${doc.title}</h1>
  <p><strong>Author:</strong> ${doc.author}</p>
  <p><strong>Created:</strong> ${doc.created_at}</p>
  <p><strong>Category:</strong> ${doc.category}</p>
  <p><strong>Tags:</strong> ${doc.tags.join(', ')}</p>
  <hr>
  <pre>${doc.content}</pre>
</body>
</html>`;
      return new Response(html, {
        headers: {
          'Content-Type': 'text/html',
          'Content-Disposition': `attachment; filename="${doc.file_name}.html"`
        }
      });
    } else {
      // Default: JSON export
      return c.json(doc);
    }
  } catch (error) {
    ProxyLogger.error('KB document export failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Export failed' }, 500);
  }
});

// GET /kb/docs/:uuid/diff - Compare versions (NEW)
app.get('/kb/docs/:uuid/diff', async (c) => {
  try {
    const uuid = c.req.param('uuid');
    const version1 = parseInt(c.req.query('version1') || '0');
    const version2 = parseInt(c.req.query('version2') || '0');

    if (!version1 || !version2) {
      return c.json({ error: 'version1 and version2 query parameters required' }, 400);
    }

    if (!c.env.CATALOG_STORE) {
      return c.json({ error: 'Storage not available' }, 503);
    }

    const versionKey = `kb:doc:${uuid}:versions`;
    const versionsData = await c.env.CATALOG_STORE.get(versionKey);

    if (!versionsData) {
      return c.json({ error: 'No versions found' }, 404);
    }

    const versions = JSON.parse(versionsData);
    const v1 = versions.find((v: any) => v.version_number === version1);
    const v2 = versions.find((v: any) => v.version_number === version2);

    if (!v1 || !v2) {
      return c.json({ error: 'One or both versions not found' }, 404);
    }

    // Simple diff (character-based)
    const content1 = v1.previous_content || v1.content || '';
    const content2 = v2.previous_content || v2.content || '';

    const diff = {
      version1: { number: version1, length: content1.length, created_at: v1.created_at },
      version2: { number: version2, length: content2.length, created_at: v2.created_at },
      size_change: content2.length - content1.length,
      content_v1: content1,
      content_v2: content2
    };

    ProxyLogger.info('KB version diff generated', { uuid, version1, version2 });

    return c.json(diff);
  } catch (error) {
    ProxyLogger.error('KB version diff failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Diff failed' }, 500);
  }
});

// GET /instructions - Complete API reference and instructions
app.get('/instructions', async (c) => {
  const instructions = {
    title: 'KB Automation System - Complete API Reference',
    version: '3.0.0',
    timestamp: new Date().toISOString(),
    baseUrl: new URL(c.req.url).origin,
    sections: {
      'Core CRUD Operations': {
        'Upload Document': {
          endpoint: 'POST /kb/docs',
          description: 'Upload a new document to the knowledge base',
          parameters: {
            file_name: 'string (required) - Name of the document',
            content: 'string (required) - Document content',
            tags: 'string[] (optional) - Document tags',
            status: 'string (optional) - Document status (draft, active, archived, final)',
            category: 'string (optional) - Document category',
            priority: 'string (optional) - Priority level',
            metadata: 'object (optional) - Custom metadata'
          },
          example: `curl -X POST https://claude-project-proxy.authorityandbrand.workers.dev/kb/docs \\
  -H "Content-Type: application/json" \\
  -d '{"file_name":"analysis.md","content":"# Analysis\\n\\nContent...","tags":["analysis"]}'`
        },
        'List Documents': {
          endpoint: 'GET /kb/docs',
          description: 'List documents with filtering and pagination',
          parameters: {
            limit: 'number (optional) - Items per page (default: 10)',
            offset: 'number (optional) - Pagination offset (default: 0)',
            sort: 'string (optional) - Sort field (default: created_at)',
            sort_dir: 'string (optional) - Sort direction (asc/desc)',
            filter: 'string (optional) - Filter expression',
            tags: 'string (optional) - Filter by tags',
            status: 'string (optional) - Filter by status'
          }
        },
        'Find Document by Name': {
          endpoint: 'GET /kb/docs/find',
          parameters: {
            name: 'string (required) - Document name to search',
            exact: 'boolean (optional) - Exact match (default: false)',
            case_sensitive: 'boolean (optional) - Case sensitive (default: false)'
          }
        },
        'Append to Document': {
          endpoint: 'POST /kb/docs/append',
          description: 'Append content to an existing document',
          parameters: {
            doc_uuid: 'string (required) - Document UUID',
            content: 'string (required) - Content to append',
            separator: 'string (optional) - Content separator',
            append_metadata: 'object (optional) - Metadata for append'
          }
        },
        'Append Section': {
          endpoint: 'POST /kb/docs/append-section',
          description: 'Append a markdown section to document',
          parameters: {
            doc_uuid: 'string (required) - Document UUID',
            section_title: 'string (required) - Section title (e.g., "## Section Name")',
            content: 'string (required) - Section content',
            insert_before: 'string (optional) - Insert before this section'
          }
        },
        'Update Section': {
          endpoint: 'PATCH /kb/docs/:uuid/section',
          parameters: {
            section_title: 'string (required) - Section to update',
            new_content: 'string (required) - New section content'
          }
        },
        'Update Metadata': {
          endpoint: 'PATCH /kb/docs/:uuid',
          parameters: {
            tags: 'string[] (optional) - New tags',
            status: 'string (optional) - New status',
            category: 'string (optional) - New category',
            priority: 'string (optional) - New priority',
            metadata: 'object (optional) - New metadata'
          }
        },
        'Delete Document': {
          endpoint: 'DELETE /kb/docs/:uuid',
          parameters: {
            soft: 'boolean (optional) - Soft delete (default: false)'
          }
        }
      },
      'Catalog & Organization': {
        'Get Catalog': {
          endpoint: 'GET /kb/catalog',
          parameters: {
            include_history: 'boolean - Include version history',
            include_metadata: 'boolean - Include metadata'
          }
        },
        'Catalog Statistics': {
          endpoint: 'GET /kb/catalog/stats',
          description: 'Get catalog statistics and analytics'
        },
        'Categorize Documents': {
          endpoint: 'POST /kb/catalog/categorize',
          parameters: {
            doc_uuids: 'string[] (required) - Document UUIDs',
            category: 'string (required) - Category to assign'
          }
        },
        'Tag Documents': {
          endpoint: 'POST /kb/catalog/tag',
          parameters: {
            doc_uuids: 'string[] (required) - Document UUIDs',
            tags: 'string[] (required) - Tags to assign'
          }
        }
      },
      'Version Control': {
        'Create Version': {
          endpoint: 'POST /kb/version',
          description: 'Create a version snapshot of a document',
          parameters: {
            doc_uuid: 'string (required) - Document UUID',
            label: 'string (optional) - Version label'
          }
        },
        'List Versions': {
          endpoint: 'GET /kb/version/:uuid',
          description: 'List all versions of a document'
        }
      },
      'Batch Operations': {
        'Batch Append': {
          endpoint: 'POST /kb/batch-append',
          description: 'Perform multiple append operations',
          parameters: {
            operations: 'object[] (required) - Array of append operations'
          }
        }
      },
      'File Downloads': {
        'Download Conversation File': {
          endpoint: 'GET /api/organizations/:orgId/conversations/:conversationId/wiggle/download-file',
          description: 'Download a file created during a Claude conversation',
          parameters: {
            orgId: 'string (required) - Organization ID',
            conversationId: 'string (required) - Conversation ID',
            path: 'string (required) - File path (e.g., /mnt/user-data/outputs/filename.md)'
          },
          note: 'Files created by Claude during conversations are stored at /mnt/user-data/outputs/{filename}',
          example: `curl "https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/f1f8a19a-2cfe-46d4-90ac-7e923275f907/conversations/fe8a6ac6-39c7-4245-8125-06439feda16c/wiggle/download-file?path=%2Fmnt%2Fuser-data%2Foutputs%2FDETAILED_DEFECT_ANALYSIS.md" \\
  -H "Accept: application/octet-stream" \\
  -o DETAILED_DEFECT_ANALYSIS.md`,
          response_headers: {
            'Content-Type': 'application/octet-stream (or based on file type)',
            'Content-Disposition': 'attachment; filename*=utf-8\'\'DETAILED_DEFECT_ANALYSIS.md',
            'Content-Length': 'File size in bytes',
            'X-Request-ID': 'Unique request identifier',
            'X-File-Size': 'File size',
            'X-Proxy-Time': 'Proxy processing time in ms'
          }
        }
      },
      'Project Document Upload': {
        'Upload Document to Project': {
          endpoint: 'POST /api/organizations/:orgId/projects/:projectId/docs',
          description: 'Upload a document directly to a Claude project with full parameter support',
          parameters: {
            orgId: 'string (required) - Organization ID',
            projectId: 'string (required) - Project ID',
            file_name: 'string (required) - Document file name (e.g., "analysis.md")',
            content: 'string (required) - Document content (supports Markdown, JSON, HTML, XML, CSV, text, code, PDF/DOCX base64)',
            tags: 'string[] (optional) - Document tags for categorization',
            status: 'enum (optional) - Document status: draft, active, archived, or final',
            category: 'enum (optional) - Document category: general, kb_automation, foreclosure, legal, research, analysis, or documentation',
            priority: 'enum (optional) - Priority level: low, medium, or high',
            metadata: 'object (optional) - Custom metadata object'
          },
          constraints: {
            'Max File Size': '~10 MB',
            'Timeout': '30 seconds',
            'Content Types': 'Markdown, JSON, HTML, XML, CSV, plain text, code files, PDF/DOCX (base64)'
          },
          example_basic: `curl -X POST https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/f1f8a19a-2cfe-46d4-90ac-7e923275f907/projects/019a7525-9042-7351-8405-13b145a0e0a6/docs \\
  -H "Content-Type: application/json" \\
  -d '{"file_name":"analysis.md","content":"# Analysis\\n\\nContent..."}'`,
          example_full: `curl -X POST https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/f1f8a19a-2cfe-46d4-90ac-7e923275f907/projects/019a7525-9042-7351-8405-13b145a0e0a6/docs \\
  -H "Content-Type: application/json" \\
  -d '{
    "file_name": "defect_analysis.md",
    "content": "# Defect Analysis\\n\\n## Executive Summary\\n...",
    "tags": ["analysis", "defects", "high-priority"],
    "status": "active",
    "category": "foreclosure",
    "priority": "high",
    "metadata": {
      "analyst": "John Smith",
      "date": "2025-11-12",
      "project": "ACME-001"
    }
  }'`,
          example_python: `import requests
import json

url = "https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/f1f8a19a-2cfe-46d4-90ac-7e923275f907/projects/019a7525-9042-7351-8405-13b145a0e0a6/docs"

payload = {
    "file_name": "analysis.md",
    "content": "# Analysis\\n\\nContent...",
    "tags": ["analysis"],
    "status": "active",
    "category": "research",
    "priority": "high"
}

response = requests.post(url, json=payload)
if response.status_code == 200:
    doc = response.json()
    print(f"Document created: {doc.get('uuid')}")
else:
    print(f"Error: {response.status_code}")`,
          response_format: {
            uuid: 'Document UUID',
            file_name: 'Document file name',
            size: 'Document size in bytes',
            created_at: 'Creation timestamp',
            status: 'Document status',
            _meta: {
              requestId: 'Unique request identifier',
              uploadedAt: 'Upload timestamp',
              processingTime: 'Processing time in milliseconds'
            }
          },
          error_codes: {
            '400': 'Bad request (invalid parameters or missing required fields)',
            '401': 'Unauthorized (authentication failed)',
            '404': 'Not found (organization or project not found)',
            '413': 'Payload too large (exceeds 10MB limit)',
            '500': 'Server error'
          }
        }
      },
      'Task Verification & Self-Checks': {
        'Get KB Statistics': {
          endpoint: 'GET /api/organizations/:orgId/projects/:projectId/kb/stats',
          description: 'Retrieve knowledge base statistics for task verification and self-checks (cached for 5 minutes)',
          parameters: {
            orgId: 'string (required) - Organization ID',
            projectId: 'string (required) - Project ID',
            skip_cache: 'boolean (optional) - Bypass cache and fetch fresh stats (query param: ?skip_cache=true)'
          },
          use_cases: {
            'Task Completion Verification': 'Check KB stats before/after a task to verify documents were created',
            'Size Monitoring': 'Track total KB size to ensure documents are being stored',
            'Category Distribution': 'Monitor how documents are being categorized',
            'Health Checks': 'Automated health checks to verify KB is functioning'
          },
          example_basic: `curl "https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/f1f8a19a-2cfe-46d4-90ac-7e923275f907/projects/019a7525-9042-7351-8405-13b145a0e0a6/kb/stats"`,
          example_skip_cache: `curl "https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/f1f8a19a-2cfe-46d4-90ac-7e923275f907/projects/019a7525-9042-7351-8405-13b145a0e0a6/kb/stats?skip_cache=true"`,
          example_python_verification: `import requests
import time

org_id = "f1f8a19a-2cfe-46d4-90ac-7e923275f907"
project_id = "019a7525-9042-7351-8405-13b145a0e0a6"
base_url = "https://claude-project-proxy.authorityandbrand.workers.dev"

# Get stats BEFORE task
print("📊 Checking KB stats BEFORE task...")
before = requests.get(
    f"{base_url}/api/organizations/{org_id}/projects/{project_id}/kb/stats"
).json()
before_count = before.get('total_documents', 0)
before_size = before.get('total_size', 0)
print(f"  Documents: {before_count}, Size: {before_size} bytes")

# Execute task (e.g., create document)
print("\\n⚙️  Executing task...")
response = requests.post(
    f"{base_url}/api/organizations/{org_id}/projects/{project_id}/docs",
    json={
        "file_name": "task_result.md",
        "content": "# Task Result\\n\\nDocumentation...",
        "tags": ["task_result"],
        "status": "active"
    }
)
doc = response.json()
print(f"  Document created: {doc.get('uuid')}")

# Wait a moment for stats to update
time.sleep(1)

# Get stats AFTER task (skip cache to get fresh data)
print("\\n📊 Checking KB stats AFTER task...")
after = requests.get(
    f"{base_url}/api/organizations/{org_id}/projects/{project_id}/kb/stats?skip_cache=true"
).json()
after_count = after.get('total_documents', 0)
after_size = after.get('total_size', 0)
print(f"  Documents: {after_count}, Size: {after_size} bytes")

# Verify task completion
print("\\n✅ Task Verification:")
doc_created = after_count > before_count
size_increased = after_size > before_size
print(f"  Document created: {'✓' if doc_created else '✗'}")
print(f"  Size increased: {'✓' if size_increased else '✗'}")
print(f"  Status: {'PASSED' if (doc_created and size_increased) else 'FAILED'}")`,
          response_format: {
            total_documents: 'Total number of documents in KB',
            total_size: 'Total KB size in bytes',
            by_category: 'Document count by category',
            by_tag: 'Document count by tag',
            by_status: 'Document count by status',
            _meta: {
              requestId: 'Unique request identifier',
              retrievedAt: 'Timestamp when stats were retrieved',
              processingTime: 'Processing time in milliseconds',
              cached: 'Whether response came from cache'
            }
          }
        }
      }
    },
    'Pre-defined Categories': [
      'general', 'kb_automation', 'foreclosure', 'legal', 'research', 'analysis', 'documentation'
    ],
    'Pre-defined Tags': {
      'status': ['draft', 'active', 'archived', 'final'],
      'type': ['api', 'guide', 'example', 'reference', 'workflow'],
      'domain': ['foreclosure', 'legal', 'financial', 'technical']
    },
    'Quick Start': {
      python: `from enhanced_kb_automation import KBAutomation

kb = KBAutomation(
    org_id="f1f8a19a-2cfe-46d4-90ac-7e923275f907",
    project_id="019a78c7-267f-7763-8310-fb6af89e80d3"
)

# Upload document
doc = kb.upload_document(
    file_name="analysis.md",
    content="# Analysis\\n\\nContent...",
    tags=["analysis"]
)

# Append to document
kb.append_to_document(doc['uuid'], "## New Findings\\n...")

# Get catalog
stats = kb.get_catalog_stats()`,
      curl: `# Upload document
curl -X POST https://claude-project-proxy.authorityandbrand.workers.dev/kb/docs \\
  -H "Content-Type: application/json" \\
  -d '{"file_name":"analysis.md","content":"# Analysis\\n\\nContent..."}'

# List documents
curl https://claude-project-proxy.authorityandbrand.workers.dev/kb/docs?limit=10

# Append to document
curl -X POST https://claude-project-proxy.authorityandbrand.workers.dev/kb/docs/append \\
  -H "Content-Type: application/json" \\
  -d '{"doc_uuid":"<uuid>","content":"## New Section\\n..."}'`
    }
  };

  return c.json(instructions);
});

// ============================================================================
// DATABASE MANAGEMENT ROUTES
// ============================================================================

// Initialize Database Schema
app.post('/db/init', async (c) => {
  if (c.env.DATABASE_ENABLE !== 'true') {
    return c.json({ error: 'Database not enabled' }, 400);
  }

  const dbService = new DatabaseService(c.env.DB);

  try {
    // Create tables for case management with enhanced servicer/property/timeline support
    await dbService.exec(`
      -- Projects table
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL,
        name TEXT NOT NULL,
        knowledge_size INTEGER DEFAULT 0,
        max_knowledge_size INTEGER DEFAULT 2000000,
        project_status TEXT DEFAULT 'active',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      -- Servicers table - Legal defendants/defendants
      CREATE TABLE IF NOT EXISTS servicers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        entity_type TEXT,
        liability_percentage INTEGER,
        primary_violations TEXT,
        status TEXT DEFAULT 'active',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      -- Properties table - Individual properties in litigation
      CREATE TABLE IF NOT EXISTS properties (
        id TEXT PRIMARY KEY,
        address TEXT NOT NULL,
        county TEXT,
        property_id TEXT,
        loan_amount DECIMAL,
        current_owner TEXT,
        litigation_status TEXT DEFAULT 'open',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      -- Servicer-Case Assignments - Links servicers to cases
      CREATE TABLE IF NOT EXISTS servicer_case_assignments (
        id TEXT PRIMARY KEY,
        servicer_id TEXT NOT NULL,
        case_id TEXT NOT NULL,
        primary_contact TEXT,
        legal_basis TEXT,
        liability_assessment TEXT,
        settlement_value DECIMAL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (servicer_id) REFERENCES servicers(id)
      );

      -- Case documents table
      CREATE TABLE IF NOT EXISTS case_documents (
        uuid TEXT PRIMARY KEY,
        document_id TEXT UNIQUE,
        project_id TEXT NOT NULL,
        org_id TEXT NOT NULL,
        file_name TEXT NOT NULL,
        file_path TEXT,
        file_size INTEGER,
        document_type TEXT,
        case_id TEXT,
        servicer_id TEXT,
        property_id TEXT,
        category TEXT,
        content_hash TEXT,
        file_hash_sha256 TEXT,
        uploaded_by TEXT,
        legal_significance TEXT,
        timeline_event_id TEXT,
        cross_references TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id) REFERENCES projects(id),
        FOREIGN KEY (servicer_id) REFERENCES servicers(id),
        FOREIGN KEY (property_id) REFERENCES properties(id)
      );

      -- Document metadata - Additional metadata for documents
      CREATE TABLE IF NOT EXISTS document_metadata (
        id TEXT PRIMARY KEY,
        document_id TEXT NOT NULL,
        file_size_bytes INTEGER,
        file_hash_md5 TEXT,
        extraction_status TEXT,
        citation_format TEXT,
        legal_context TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (document_id) REFERENCES case_documents(document_id)
      );

      -- Timeline events - Track key case events
      CREATE TABLE IF NOT EXISTS timeline_events (
        id TEXT PRIMARY KEY,
        event_date DATE NOT NULL,
        event_type TEXT NOT NULL,
        servicer_id TEXT,
        property_id TEXT,
        description TEXT,
        legal_significance TEXT,
        related_documents TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (servicer_id) REFERENCES servicers(id),
        FOREIGN KEY (property_id) REFERENCES properties(id)
      );

      -- Document cross-references - Links between documents
      CREATE TABLE IF NOT EXISTS document_cross_references (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source_doc_id TEXT NOT NULL,
        related_doc_id TEXT NOT NULL,
        relationship_type TEXT,
        legal_significance TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (source_doc_id) REFERENCES case_documents(document_id),
        FOREIGN KEY (related_doc_id) REFERENCES case_documents(document_id)
      );

      -- Agent assignments - Tracks agent-to-servicer/property assignments
      CREATE TABLE IF NOT EXISTS agent_assignments (
        id TEXT PRIMARY KEY,
        agent_name TEXT NOT NULL,
        assigned_servicer_id TEXT,
        assigned_property_id TEXT,
        role TEXT,
        active BOOLEAN DEFAULT 1,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (assigned_servicer_id) REFERENCES servicers(id),
        FOREIGN KEY (assigned_property_id) REFERENCES properties(id)
      );

      -- Case strategy - Settlement/litigation strategy tracking
      CREATE TABLE IF NOT EXISTS case_strategy (
        id TEXT PRIMARY KEY,
        servicer_id TEXT NOT NULL,
        property_id TEXT,
        settlement_value_estimate DECIMAL,
        litigation_strength TEXT,
        key_evidence_ids TEXT,
        strategic_priority TEXT,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (servicer_id) REFERENCES servicers(id),
        FOREIGN KEY (property_id) REFERENCES properties(id)
      );

      -- Case metadata table
      CREATE TABLE IF NOT EXISTS cases (
        case_id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL,
        case_name TEXT NOT NULL,
        case_status TEXT DEFAULT 'open',
        jurisdiction TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      -- Document update log for audit trail
      CREATE TABLE IF NOT EXISTS document_audit_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        document_id TEXT NOT NULL,
        action TEXT NOT NULL,
        user_id TEXT,
        changes TEXT,
        timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      -- Create indexes for performance
      CREATE INDEX IF NOT EXISTS idx_projects_org_id ON projects(org_id);
      CREATE INDEX IF NOT EXISTS idx_servicers_liability ON servicers(liability_percentage);
      CREATE INDEX IF NOT EXISTS idx_properties_county ON properties(county);
      CREATE INDEX IF NOT EXISTS idx_servicer_assignments_servicer ON servicer_case_assignments(servicer_id);
      CREATE INDEX IF NOT EXISTS idx_servicer_assignments_case ON servicer_case_assignments(case_id);
      CREATE INDEX IF NOT EXISTS idx_documents_project_id ON case_documents(project_id);
      CREATE INDEX IF NOT EXISTS idx_documents_case_id ON case_documents(case_id);
      CREATE INDEX IF NOT EXISTS idx_documents_servicer_id ON case_documents(servicer_id);
      CREATE INDEX IF NOT EXISTS idx_documents_property_id ON case_documents(property_id);
      CREATE INDEX IF NOT EXISTS idx_documents_category ON case_documents(category);
      CREATE INDEX IF NOT EXISTS idx_documents_document_id ON case_documents(document_id);
      CREATE INDEX IF NOT EXISTS idx_timeline_servicer ON timeline_events(servicer_id);
      CREATE INDEX IF NOT EXISTS idx_timeline_property ON timeline_events(property_id);
      CREATE INDEX IF NOT EXISTS idx_timeline_date ON timeline_events(event_date);
      CREATE INDEX IF NOT EXISTS idx_cross_references ON document_cross_references(source_doc_id, related_doc_id);
      CREATE INDEX IF NOT EXISTS idx_agent_assignments_servicer ON agent_assignments(assigned_servicer_id);
      CREATE INDEX IF NOT EXISTS idx_agent_assignments_property ON agent_assignments(assigned_property_id);
      CREATE INDEX IF NOT EXISTS idx_case_strategy_servicer ON case_strategy(servicer_id);
      CREATE INDEX IF NOT EXISTS idx_cases_org_id ON cases(org_id);
      CREATE INDEX IF NOT EXISTS idx_audit_document_id ON document_audit_log(document_id);
    `);

    ProxyLogger.info('Database schema initialized', {
      tables: ['projects', 'servicers', 'properties', 'servicer_case_assignments', 'case_documents', 'document_metadata', 'timeline_events', 'document_cross_references', 'agent_assignments', 'case_strategy', 'cases', 'document_audit_log'],
      indexCount: 19
    });

    return c.json({
      success: true,
      message: 'Enhanced database schema initialized with servicer/property/timeline support',
      tables: ['projects', 'servicers', 'properties', 'servicer_case_assignments', 'case_documents', 'document_metadata', 'timeline_events', 'document_cross_references', 'agent_assignments', 'case_strategy', 'cases', 'document_audit_log'],
      indexes: 19
    });
  } catch (error) {
    ProxyLogger.error('Database initialization failed', {
      error: error instanceof Error ? error.message : 'Unknown error'
    });
    return c.json({ error: 'Database initialization failed', details: error instanceof Error ? error.message : 'Unknown' }, 500);
  }
});

// Create Project
app.post('/db/projects', async (c) => {
  const { org_id, name } = await c.req.json();
  const dbService = new DatabaseService(c.env.DB);

  try {
    const project_id = crypto.randomUUID();

    const result = await dbService.insert('projects', {
      id: project_id,
      org_id,
      name,
      knowledge_size: 0,
      max_knowledge_size: 2000000,
      project_status: 'active'
    });

    return c.json({
      project_id,
      org_id,
      name,
      created: true
    });
  } catch (error) {
    return c.json({ error: 'Failed to create project' }, 500);
  }
});

// Get Projects
app.get('/db/projects/:org_id', async (c) => {
  const org_id = c.req.param('org_id');
  const dbService = new DatabaseService(c.env.DB);

  try {
    const result = await dbService.query(
      'SELECT * FROM projects WHERE org_id = ? ORDER BY updated_at DESC',
      [org_id]
    );

    return c.json({
      projects: result.results,
      count: result.results.length
    });
  } catch (error) {
    return c.json({ error: 'Failed to fetch projects' }, 500);
  }
});

// Update Project (IMPORTANT - Database Update)
app.put('/db/projects/:project_id', async (c) => {
  const project_id = c.req.param('project_id');
  const updates = await c.req.json();
  const dbService = new DatabaseService(c.env.DB);

  try {
    // Add updated_at timestamp
    const dataToUpdate = {
      ...updates,
      updated_at: new Date().toISOString()
    };

    const result = await dbService.update('projects', dataToUpdate, { id: project_id });

    if (result.changes === 0) {
      return c.json({ error: 'Project not found' }, 404);
    }

    return c.json({
      project_id,
      updated: true,
      changes: result.changes,
      message: `Project updated successfully`
    });
  } catch (error) {
    ProxyLogger.error('Project update failed', {
      error: error instanceof Error ? error.message : 'Unknown error',
      project_id
    });
    return c.json({ error: 'Failed to update project' }, 500);
  }
});

// Create Case Document
app.post('/db/documents', async (c) => {
  const { project_id, org_id, file_name, file_path, document_type, case_id, category } = await c.req.json();
  const dbService = new DatabaseService(c.env.DB);

  try {
    const doc_uuid = crypto.randomUUID();

    const result = await dbService.insert('case_documents', {
      uuid: doc_uuid,
      project_id,
      org_id,
      file_name,
      file_path,
      document_type,
      case_id,
      category
    });

    return c.json({
      uuid: doc_uuid,
      file_name,
      created: true
    });
  } catch (error) {
    return c.json({ error: 'Failed to create document record' }, 500);
  }
});

// Get Case Documents
app.get('/db/documents/:case_id', async (c) => {
  const case_id = c.req.param('case_id');
  const category = c.req.query('category');
  const dbService = new DatabaseService(c.env.DB);

  try {
    let sql = 'SELECT * FROM case_documents WHERE case_id = ?';
    const params: any[] = [case_id];

    if (category) {
      sql += ' AND category = ?';
      params.push(category);
    }

    sql += ' ORDER BY created_at DESC';

    const result = await dbService.query(sql, params);

    return c.json({
      documents: result.results,
      count: result.results.length,
      case_id
    });
  } catch (error) {
    return c.json({ error: 'Failed to fetch documents' }, 500);
  }
});

// Update Document Metadata (IMPORTANT - Database Update)
app.put('/db/documents/:doc_uuid', async (c) => {
  const doc_uuid = c.req.param('doc_uuid');
  const updates = await c.req.json();
  const user_id = c.req.header('X-User-ID') || 'anonymous';

  const dbService = new DatabaseService(c.env.DB);

  try {
    // Log the update to audit trail
    await dbService.insert('document_audit_log', {
      document_id: doc_uuid,
      action: 'UPDATE',
      user_id,
      changes: JSON.stringify(updates)
    });

    // Update the document
    const result = await dbService.update('case_documents', 
      { ...updates, updated_at: new Date().toISOString() },
      { uuid: doc_uuid }
    );

    if (result.changes === 0) {
      return c.json({ error: 'Document not found' }, 404);
    }

    return c.json({
      uuid: doc_uuid,
      updated: true,
      changes: result.changes,
      message: 'Document metadata updated'
    });
  } catch (error) {
    return c.json({ error: 'Failed to update document' }, 500);
  }
});

// Delete Document
app.delete('/db/documents/:doc_uuid', async (c) => {
  const doc_uuid = c.req.param('doc_uuid');
  const user_id = c.req.header('X-User-ID') || 'anonymous';
  const dbService = new DatabaseService(c.env.DB);

  try {
    // Log deletion to audit trail
    await dbService.insert('document_audit_log', {
      document_id: doc_uuid,
      action: 'DELETE',
      user_id
    });

    // Delete the document
    const result = await dbService.delete('case_documents', { uuid: doc_uuid });

    return c.json({
      uuid: doc_uuid,
      deleted: true,
      message: 'Document deleted (audit logged)'
    });
  } catch (error) {
    return c.json({ error: 'Failed to delete document' }, 500);
  }
});

// Create or Get Case
app.post('/db/cases', async (c) => {
  const { org_id, case_name, jurisdiction } = await c.req.json();
  const dbService = new DatabaseService(c.env.DB);

  try {
    const case_id = crypto.randomUUID();

    await dbService.insert('cases', {
      case_id,
      org_id,
      case_name,
      jurisdiction,
      case_status: 'open'
    });

    return c.json({
      case_id,
      case_name,
      created: true
    });
  } catch (error) {
    return c.json({ error: 'Failed to create case' }, 500);
  }
});

// Get Cases by Organization
app.get('/db/cases/:org_id', async (c) => {
  const org_id = c.req.param('org_id');
  const dbService = new DatabaseService(c.env.DB);

  try {
    const result = await dbService.query(
      'SELECT * FROM cases WHERE org_id = ? ORDER BY created_at DESC',
      [org_id]
    );

    return c.json({
      cases: result.results,
      count: result.results.length
    });
  } catch (error) {
    return c.json({ error: 'Failed to fetch cases' }, 500);
  }
});

// Update Case Status (IMPORTANT - Database Update)
app.put('/db/cases/:case_id', async (c) => {
  const case_id = c.req.param('case_id');
  const { case_status, case_name, jurisdiction } = await c.req.json();
  const dbService = new DatabaseService(c.env.DB);

  try {
    const result = await dbService.update('cases',
      {
        case_status,
        case_name,
        jurisdiction,
        updated_at: new Date().toISOString()
      },
      { case_id }
    );

    if (result.changes === 0) {
      return c.json({ error: 'Case not found' }, 404);
    }

    return c.json({
      case_id,
      updated: true,
      status: case_status,
      message: 'Case updated successfully'
    });
  } catch (error) {
    return c.json({ error: 'Failed to update case' }, 500);
  }
});

// Get Audit Log for Document
app.get('/db/audit/:document_id', async (c) => {
  const document_id = c.req.param('document_id');
  const dbService = new DatabaseService(c.env.DB);

  try {
    const result = await dbService.query(
      'SELECT * FROM document_audit_log WHERE document_id = ? ORDER BY timestamp DESC',
      [document_id]
    );

    return c.json({
      audit_log: result.results,
      count: result.results.length,
      document_id
    });
  } catch (error) {
    return c.json({ error: 'Failed to fetch audit log' }, 500);
  }
});

// Database Status Check
app.get('/db/health', async (c) => {
  const dbService = new DatabaseService(c.env.DB);

  try {
    const result = await dbService.query('SELECT 1 as health');

    return c.json({
      database: 'healthy',
      status: 'connected',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    return c.json({
      database: 'unhealthy',
      error: error instanceof Error ? error.message : 'Unknown error',
      timestamp: new Date().toISOString()
    }, 500);
  }
});

// ============================================================================
// SERVICER/PROPERTY/TIMELINE MANAGEMENT ENDPOINTS
// ============================================================================

// Create Servicer
app.post('/db/servicers', async (c) => {
  const { name, entity_type, liability_percentage, primary_violations, status } = await c.req.json();
  const dbService = new DatabaseService(c.env.DB);

  try {
    const servicer_id = crypto.randomUUID();

    await dbService.insert('servicers', {
      id: servicer_id,
      name,
      entity_type: entity_type || 'Legal Entity',
      liability_percentage: liability_percentage || 0,
      primary_violations: primary_violations || '',
      status: status || 'active'
    });

    return c.json({
      servicer_id,
      name,
      liability_percentage,
      created: true
    });
  } catch (error) {
    return c.json({ error: 'Failed to create servicer' }, 500);
  }
});

// Get Servicers
app.get('/db/servicers', async (c) => {
  const dbService = new DatabaseService(c.env.DB);

  try {
    const result = await dbService.query(
      'SELECT * FROM servicers ORDER BY liability_percentage DESC, updated_at DESC'
    );

    return c.json({
      servicers: result.results,
      count: result.results.length
    });
  } catch (error) {
    return c.json({ error: 'Failed to fetch servicers' }, 500);
  }
});

// Get Servicer Details
app.get('/db/servicers/:servicer_id', async (c) => {
  const servicer_id = c.req.param('servicer_id');
  const dbService = new DatabaseService(c.env.DB);

  try {
    const result = await dbService.query(
      'SELECT * FROM servicers WHERE id = ?',
      [servicer_id]
    );

    if (result.results.length === 0) {
      return c.json({ error: 'Servicer not found' }, 404);
    }

    return c.json(result.results[0]);
  } catch (error) {
    return c.json({ error: 'Failed to fetch servicer' }, 500);
  }
});

// Update Servicer
app.put('/db/servicers/:servicer_id', async (c) => {
  const servicer_id = c.req.param('servicer_id');
  const updates = await c.req.json();
  const dbService = new DatabaseService(c.env.DB);

  try {
    const dataToUpdate = {
      ...updates,
      updated_at: new Date().toISOString()
    };

    const result = await dbService.update('servicers', dataToUpdate, { id: servicer_id });

    return c.json({
      servicer_id,
      updated: true,
      changes: result.changes
    });
  } catch (error) {
    return c.json({ error: 'Failed to update servicer' }, 500);
  }
});

// Create Property
app.post('/db/properties', async (c) => {
  const { address, county, property_id, loan_amount, current_owner, litigation_status } = await c.req.json();
  const dbService = new DatabaseService(c.env.DB);

  try {
    const prop_id = crypto.randomUUID();

    await dbService.insert('properties', {
      id: prop_id,
      address,
      county: county || '',
      property_id: property_id || '',
      loan_amount: loan_amount || 0,
      current_owner: current_owner || '',
      litigation_status: litigation_status || 'open'
    });

    return c.json({
      property_id: prop_id,
      address,
      created: true
    });
  } catch (error) {
    return c.json({ error: 'Failed to create property' }, 500);
  }
});

// Get Properties by County
app.get('/db/properties', async (c) => {
  const county = c.req.query('county');
  const dbService = new DatabaseService(c.env.DB);

  try {
    let query = 'SELECT * FROM properties';
    let params = [];

    if (county) {
      query += ' WHERE county = ?';
      params.push(county);
    }

    query += ' ORDER BY created_at DESC';

    const result = await dbService.query(query, params.length > 0 ? params : undefined);

    return c.json({
      properties: result.results,
      count: result.results.length
    });
  } catch (error) {
    return c.json({ error: 'Failed to fetch properties' }, 500);
  }
});

// Get Property Details
app.get('/db/properties/:property_id', async (c) => {
  const property_id = c.req.param('property_id');
  const dbService = new DatabaseService(c.env.DB);

  try {
    const result = await dbService.query(
      'SELECT * FROM properties WHERE id = ?',
      [property_id]
    );

    if (result.results.length === 0) {
      return c.json({ error: 'Property not found' }, 404);
    }

    return c.json(result.results[0]);
  } catch (error) {
    return c.json({ error: 'Failed to fetch property' }, 500);
  }
});

// Create Timeline Event
app.post('/db/timeline-events', async (c) => {
  const { event_date, event_type, servicer_id, property_id, description, legal_significance, related_documents } = await c.req.json();
  const dbService = new DatabaseService(c.env.DB);

  try {
    const event_id = crypto.randomUUID();

    await dbService.insert('timeline_events', {
      id: event_id,
      event_date,
      event_type,
      servicer_id: servicer_id || null,
      property_id: property_id || null,
      description: description || '',
      legal_significance: legal_significance || '',
      related_documents: related_documents || ''
    });

    return c.json({
      event_id,
      event_date,
      event_type,
      created: true
    });
  } catch (error) {
    return c.json({ error: 'Failed to create timeline event' }, 500);
  }
});

// Get Timeline Events for Servicer
app.get('/db/timeline-events/servicer/:servicer_id', async (c) => {
  const servicer_id = c.req.param('servicer_id');
  const dbService = new DatabaseService(c.env.DB);

  try {
    const result = await dbService.query(
      'SELECT * FROM timeline_events WHERE servicer_id = ? ORDER BY event_date ASC',
      [servicer_id]
    );

    return c.json({
      events: result.results,
      count: result.results.length,
      servicer_id
    });
  } catch (error) {
    return c.json({ error: 'Failed to fetch timeline events' }, 500);
  }
});

// Get Timeline Events for Property
app.get('/db/timeline-events/property/:property_id', async (c) => {
  const property_id = c.req.param('property_id');
  const dbService = new DatabaseService(c.env.DB);

  try {
    const result = await dbService.query(
      'SELECT * FROM timeline_events WHERE property_id = ? ORDER BY event_date ASC',
      [property_id]
    );

    return c.json({
      events: result.results,
      count: result.results.length,
      property_id
    });
  } catch (error) {
    return c.json({ error: 'Failed to fetch timeline events' }, 500);
  }
});

// Create Servicer-Case Assignment
app.post('/db/servicer-assignments', async (c) => {
  const { servicer_id, case_id, primary_contact, legal_basis, liability_assessment, settlement_value } = await c.req.json();
  const dbService = new DatabaseService(c.env.DB);

  try {
    const assignment_id = crypto.randomUUID();

    await dbService.insert('servicer_case_assignments', {
      id: assignment_id,
      servicer_id,
      case_id,
      primary_contact: primary_contact || '',
      legal_basis: legal_basis || '',
      liability_assessment: liability_assessment || '',
      settlement_value: settlement_value || 0
    });

    return c.json({
      assignment_id,
      servicer_id,
      case_id,
      created: true
    });
  } catch (error) {
    return c.json({ error: 'Failed to create servicer assignment' }, 500);
  }
});

// Get Assignments for Servicer
app.get('/db/servicer-assignments/servicer/:servicer_id', async (c) => {
  const servicer_id = c.req.param('servicer_id');
  const dbService = new DatabaseService(c.env.DB);

  try {
    const result = await dbService.query(
      'SELECT * FROM servicer_case_assignments WHERE servicer_id = ? ORDER BY created_at DESC',
      [servicer_id]
    );

    return c.json({
      assignments: result.results,
      count: result.results.length,
      servicer_id
    });
  } catch (error) {
    return c.json({ error: 'Failed to fetch assignments' }, 500);
  }
});

// Get Case Strategy
app.post('/db/case-strategy', async (c) => {
  const { servicer_id, property_id, settlement_value_estimate, litigation_strength, key_evidence_ids, strategic_priority } = await c.req.json();
  const dbService = new DatabaseService(c.env.DB);

  try {
    const strategy_id = crypto.randomUUID();

    await dbService.insert('case_strategy', {
      id: strategy_id,
      servicer_id,
      property_id: property_id || null,
      settlement_value_estimate: settlement_value_estimate || 0,
      litigation_strength: litigation_strength || 'unknown',
      key_evidence_ids: key_evidence_ids || '',
      strategic_priority: strategic_priority || 'normal'
    });

    return c.json({
      strategy_id,
      servicer_id,
      created: true
    });
  } catch (error) {
    return c.json({ error: 'Failed to create case strategy' }, 500);
  }
});

// Get Strategy for Servicer
app.get('/db/case-strategy/servicer/:servicer_id', async (c) => {
  const servicer_id = c.req.param('servicer_id');
  const dbService = new DatabaseService(c.env.DB);

  try {
    const result = await dbService.query(
      'SELECT * FROM case_strategy WHERE servicer_id = ? ORDER BY updated_at DESC',
      [servicer_id]
    );

    return c.json({
      strategies: result.results,
      count: result.results.length,
      servicer_id
    });
  } catch (error) {
    return c.json({ error: 'Failed to fetch case strategies' }, 500);
  }
});

// =====================================================
// AUTOMATION ENDPOINTS
// =====================================================

// Automation Job Service - Manages job queue and status using KV storage
class AutomationJobService {
  private kv: KVNamespace;

  constructor(kv: KVNamespace) {
    this.kv = kv;
  }

  // Generate unique job ID
  private generateJobId(): string {
    return `job_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }

  // Create a new job
  async createJob(action: 'analyze' | 'optimize', params: any, mode?: 'dry_run' | 'live'): Promise<string> {
    const jobId = this.generateJobId();
    const job = {
      job_id: jobId,
      action,
      status: 'queued',
      mode: mode || 'dry_run',
      params,
      created_at: new Date().toISOString(),
      started_at: null,
      completed_at: null,
      progress: { current: 0, total: 0, percent: 0 },
      results: null,
      error: null
    };

    await this.kv.put(`automation:job:${jobId}`, JSON.stringify(job), {
      expirationTtl: 86400 * 7 // Keep job data for 7 days
    });

    // Add to pending queue
    const pendingJobs = await this.getPendingJobs();
    pendingJobs.push(jobId);
    await this.kv.put('automation:queue:pending', JSON.stringify(pendingJobs), {
      expirationTtl: 86400 * 7
    });

    ProxyLogger.info('Automation job created', { jobId, action, mode });
    return jobId;
  }

  // Get job status
  async getJob(jobId: string): Promise<any> {
    const jobData = await this.kv.get(`automation:job:${jobId}`);
    if (!jobData) {
      throw new Error('Job not found');
    }
    return JSON.parse(jobData);
  }

  // Update job status
  async updateJob(jobId: string, updates: Partial<any>): Promise<void> {
    const job = await this.getJob(jobId);
    const updatedJob = { ...job, ...updates };

    if (updates.status === 'running' && !job.started_at) {
      updatedJob.started_at = new Date().toISOString();
    }

    if (updates.status === 'completed' || updates.status === 'failed') {
      updatedJob.completed_at = new Date().toISOString();
      const startTime = new Date(job.started_at || job.created_at).getTime();
      updatedJob.duration_seconds = Math.floor((Date.now() - startTime) / 1000);
    }

    await this.kv.put(`automation:job:${jobId}`, JSON.stringify(updatedJob), {
      expirationTtl: 86400 * 7
    });

    ProxyLogger.info('Automation job updated', { jobId, updates });
  }

  // Get pending jobs
  async getPendingJobs(): Promise<string[]> {
    const pendingData = await this.kv.get('automation:queue:pending');
    return pendingData ? JSON.parse(pendingData) : [];
  }

  // Remove job from pending queue
  async removeFromPending(jobId: string): Promise<void> {
    const pendingJobs = await this.getPendingJobs();
    const filtered = pendingJobs.filter(id => id !== jobId);
    await this.kv.put('automation:queue:pending', JSON.stringify(filtered), {
      expirationTtl: 86400 * 7
    });
  }

  // Get job history with filters
  async getHistory(filters: { limit?: number; offset?: number; action?: string; status?: string }): Promise<any> {
    const { limit = 50, offset = 0, action, status } = filters;

    // List all jobs (this is a simplified version - in production you'd use a proper index)
    const list = await this.kv.list({ prefix: 'automation:job:' });
    const jobs = [];

    for (const key of list.keys) {
      const jobData = await this.kv.get(key.name);
      if (jobData) {
        const job = JSON.parse(jobData);

        // Apply filters
        if (action && job.action !== action) continue;
        if (status && job.status !== status) continue;

        jobs.push(job);
      }
    }

    // Sort by created_at descending
    jobs.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    // Apply pagination
    const paginated = jobs.slice(offset, offset + limit);

    return {
      total: jobs.length,
      limit,
      offset,
      runs: paginated
    };
  }

  // Create schedule
  async createSchedule(schedule: any): Promise<string> {
    const scheduleId = `sched_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const scheduleData = {
      schedule_id: scheduleId,
      ...schedule,
      created_at: new Date().toISOString(),
      next_run: this.calculateNextRun(schedule)
    };

    await this.kv.put(`automation:schedule:${scheduleId}`, JSON.stringify(scheduleData), {
      expirationTtl: 86400 * 365 // Keep schedules for 1 year
    });

    ProxyLogger.info('Automation schedule created', { scheduleId, schedule });
    return scheduleId;
  }

  // Calculate next run time
  private calculateNextRun(schedule: any): string {
    const now = new Date();
    const [hours, minutes, seconds] = schedule.time.split(':').map(Number);

    let nextRun = new Date();
    nextRun.setHours(hours, minutes, seconds, 0);

    if (schedule.schedule === 'daily') {
      if (nextRun <= now) {
        nextRun.setDate(nextRun.getDate() + 1);
      }
    } else if (schedule.schedule === 'weekly') {
      const daysOfWeek = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
      const targetDay = daysOfWeek.indexOf(schedule.day_of_week.toLowerCase());
      const currentDay = nextRun.getDay();

      let daysToAdd = targetDay - currentDay;
      if (daysToAdd < 0 || (daysToAdd === 0 && nextRun <= now)) {
        daysToAdd += 7;
      }

      nextRun.setDate(nextRun.getDate() + daysToAdd);
    } else if (schedule.schedule === 'monthly') {
      if (nextRun <= now) {
        nextRun.setMonth(nextRun.getMonth() + 1);
      }
    }

    return nextRun.toISOString();
  }

  // Get all schedules
  async getSchedules(): Promise<any[]> {
    const list = await this.kv.list({ prefix: 'automation:schedule:' });
    const schedules = [];

    for (const key of list.keys) {
      const scheduleData = await this.kv.get(key.name);
      if (scheduleData) {
        schedules.push(JSON.parse(scheduleData));
      }
    }

    return schedules;
  }
}

// Middleware: Require authentication for automation endpoints
const requireAuth = async (c: any, next: () => Promise<void>) => {
  const token = c.req.header('Authorization')?.replace('Bearer ', '') || c.req.query('token');
  const sessionToken = c.env.CLAUDE_SESSION_TOKEN;

  if (!token || token !== sessionToken) {
    return c.json({ error: 'Unauthorized', code: 'UNAUTHORIZED' }, 401);
  }

  await next();
};

// 1. POST /automation/run-analysis - Trigger real_project_analyzer.py remotely
app.post('/automation/run-analysis', requireAuth, async (c) => {
  try {
    const body = await c.req.json();
    const { full_scan = true, max_projects = 100, timeout_seconds = 300 } = body;

    if (!c.env.RATE_LIMITER) {
      return c.json({ error: 'Automation service not configured (RATE_LIMITER KV required)' }, 500);
    }

    const jobService = new AutomationJobService(c.env.RATE_LIMITER);
    const jobId = await jobService.createJob('analyze', { full_scan, max_projects, timeout_seconds });

    const estimatedDuration = Math.min(timeout_seconds, max_projects * 1.2);

    return c.json({
      job_id: jobId,
      status: 'queued',
      estimated_duration: `${estimatedDuration} seconds`,
      status_endpoint: `/automation/status/${jobId}`,
      message: 'Analysis job queued. Check status endpoint for progress.'
    });
  } catch (error) {
    ProxyLogger.error('Failed to create analysis job', { error: error.message });
    return c.json({ error: 'Failed to queue analysis job', code: 'JOB_CREATE_FAILED', details: error.message }, 500);
  }
});

// 2. POST /automation/run-optimization - Trigger real_optimizer.py with dry-run or live mode
app.post('/automation/run-optimization', requireAuth, async (c) => {
  try {
    const body = await c.req.json();
    const { dry_run = true, target_projects = [], optimization_type = 'all' } = body;
    const liveMode = c.req.query('live') === 'true';

    if (!c.env.RATE_LIMITER) {
      return c.json({ error: 'Automation service not configured (RATE_LIMITER KV required)' }, 500);
    }

    const mode = liveMode ? 'live' : 'dry_run';
    const jobService = new AutomationJobService(c.env.RATE_LIMITER);
    const jobId = await jobService.createJob('optimize', { dry_run: !liveMode, target_projects, optimization_type }, mode);

    // Simulate potential changes preview
    const changes = target_projects.map((projectUuid: string) => ({
      project: projectUuid,
      action: 'enable_memory',
      status: liveMode ? 'will_apply' : 'would_apply'
    }));

    return c.json({
      job_id: jobId,
      status: 'queued',
      mode,
      warning: liveMode ? 'LIVE MODE: Real changes will be applied!' : 'DRY RUN: No actual changes will be made',
      changes: changes.length > 0 ? changes : [],
      status_endpoint: `/automation/status/${jobId}`,
      message: 'Optimization job queued. Check status endpoint for progress.'
    });
  } catch (error) {
    ProxyLogger.error('Failed to create optimization job', { error: error.message });
    return c.json({ error: 'Failed to queue optimization job', code: 'JOB_CREATE_FAILED', details: error.message }, 500);
  }
});

// 3. GET /automation/status/:job_id - Check status of running automation jobs
app.get('/automation/status/:job_id', requireAuth, async (c) => {
  try {
    const jobId = c.req.param('job_id');

    if (!c.env.RATE_LIMITER) {
      return c.json({ error: 'Automation service not configured (RATE_LIMITER KV required)' }, 500);
    }

    const jobService = new AutomationJobService(c.env.RATE_LIMITER);
    const job = await jobService.getJob(jobId);

    return c.json(job);
  } catch (error) {
    ProxyLogger.error('Failed to get job status', { error: error.message });

    if (error.message === 'Job not found') {
      return c.json({ error: 'Job not found', code: 'JOB_NOT_FOUND' }, 404);
    }

    return c.json({ error: 'Failed to retrieve job status', code: 'STATUS_FETCH_FAILED', details: error.message }, 500);
  }
});

// 4. POST /automation/schedule - Schedule recurring automation tasks
app.post('/automation/schedule', requireAuth, async (c) => {
  try {
    const body = await c.req.json();
    const { action, schedule, time, day_of_week, enabled = true } = body;

    // Validate input
    if (!action || !['analyze', 'optimize'].includes(action)) {
      return c.json({ error: 'Invalid action. Must be "analyze" or "optimize"', code: 'INVALID_ACTION' }, 400);
    }

    if (!schedule || !['daily', 'weekly', 'monthly'].includes(schedule)) {
      return c.json({ error: 'Invalid schedule. Must be "daily", "weekly", or "monthly"', code: 'INVALID_SCHEDULE' }, 400);
    }

    if (!time || !/^\d{2}:\d{2}:\d{2}$/.test(time)) {
      return c.json({ error: 'Invalid time format. Must be HH:MM:SS', code: 'INVALID_TIME' }, 400);
    }

    if (schedule === 'weekly' && !day_of_week) {
      return c.json({ error: 'day_of_week required for weekly schedule', code: 'MISSING_DAY_OF_WEEK' }, 400);
    }

    if (!c.env.RATE_LIMITER) {
      return c.json({ error: 'Automation service not configured (RATE_LIMITER KV required)' }, 500);
    }

    const jobService = new AutomationJobService(c.env.RATE_LIMITER);
    const scheduleId = await jobService.createSchedule({ action, schedule, time, day_of_week, enabled });

    const scheduleData = await c.env.RATE_LIMITER.get(`automation:schedule:${scheduleId}`);
    const parsedSchedule = JSON.parse(scheduleData);

    return c.json({
      schedule_id: scheduleId,
      action,
      schedule,
      time,
      day_of_week: day_of_week || null,
      next_run: parsedSchedule.next_run,
      status: enabled ? 'enabled' : 'disabled',
      message: 'Schedule created successfully. Note: Requires Cloudflare Cron Trigger setup.'
    });
  } catch (error) {
    ProxyLogger.error('Failed to create schedule', { error: error.message });
    return c.json({ error: 'Failed to create schedule', code: 'SCHEDULE_CREATE_FAILED', details: error.message }, 500);
  }
});

// 5. GET /automation/history - View history of all automation runs
app.get('/automation/history', requireAuth, async (c) => {
  try {
    const limit = parseInt(c.req.query('limit') || '50');
    const offset = parseInt(c.req.query('offset') || '0');
    const action = c.req.query('action');
    const status = c.req.query('status');

    if (!c.env.RATE_LIMITER) {
      return c.json({ error: 'Automation service not configured (RATE_LIMITER KV required)' }, 500);
    }

    const jobService = new AutomationJobService(c.env.RATE_LIMITER);
    const history = await jobService.getHistory({ limit, offset, action, status });

    return c.json(history);
  } catch (error) {
    ProxyLogger.error('Failed to fetch automation history', { error: error.message });
    return c.json({ error: 'Failed to retrieve history', code: 'HISTORY_FETCH_FAILED', details: error.message }, 500);
  }
});

// Bonus: GET /automation/schedules - List all schedules
app.get('/automation/schedules', requireAuth, async (c) => {
  try {
    if (!c.env.RATE_LIMITER) {
      return c.json({ error: 'Automation service not configured (RATE_LIMITER KV required)' }, 500);
    }

    const jobService = new AutomationJobService(c.env.RATE_LIMITER);
    const schedules = await jobService.getSchedules();

    return c.json({
      schedules,
      count: schedules.length
    });
  } catch (error) {
    ProxyLogger.error('Failed to fetch schedules', { error: error.message });
    return c.json({ error: 'Failed to retrieve schedules', code: 'SCHEDULE_FETCH_FAILED', details: error.message }, 500);
  }
});

// Bonus: POST /automation/process-pending - Process pending jobs (called by Cron or external trigger)
app.post('/automation/process-pending', requireAuth, async (c) => {
  try {
    if (!c.env.RATE_LIMITER) {
      return c.json({ error: 'Automation service not configured (RATE_LIMITER KV required)' }, 500);
    }

    const jobService = new AutomationJobService(c.env.RATE_LIMITER);
    const pendingJobs = await jobService.getPendingJobs();

    if (pendingJobs.length === 0) {
      return c.json({ message: 'No pending jobs', processed: 0 });
    }

    // Process first pending job (or implement concurrency logic)
    const jobId = pendingJobs[0];
    const job = await jobService.getJob(jobId);

    // Update job to running
    await jobService.updateJob(jobId, { status: 'running' });
    await jobService.removeFromPending(jobId);

    ProxyLogger.info('Processing automation job', { jobId, action: job.action });

    // Simulate job execution (in production, this would trigger actual scripts)
    // For now, we'll return instructions for external processing
    return c.json({
      message: 'Job started processing',
      job_id: jobId,
      action: job.action,
      params: job.params,
      instructions: {
        analyze: 'Run: python real_project_analyzer.py with provided params',
        optimize: 'Run: python real_optimizer.py with provided params'
      }[job.action],
      webhook_url: `${c.req.url.replace('/automation/process-pending', '')}/automation/webhook/${jobId}`,
      note: 'External script should call webhook_url with results when complete'
    });
  } catch (error) {
    ProxyLogger.error('Failed to process pending jobs', { error: error.message });
    return c.json({ error: 'Failed to process jobs', code: 'PROCESS_FAILED', details: error.message }, 500);
  }
});

// Bonus: POST /automation/webhook/:job_id - Receive results from external automation scripts
app.post('/automation/webhook/:job_id', async (c) => {
  try {
    const jobId = c.req.param('job_id');
    const body = await c.req.json();
    const { status, results, error, progress } = body;

    if (!c.env.RATE_LIMITER) {
      return c.json({ error: 'Automation service not configured (RATE_LIMITER KV required)' }, 500);
    }

    const jobService = new AutomationJobService(c.env.RATE_LIMITER);

    // Update job with results
    await jobService.updateJob(jobId, {
      status: status || 'completed',
      results,
      error,
      progress: progress || { current: 100, total: 100, percent: 100 }
    });

    ProxyLogger.info('Automation job updated via webhook', { jobId, status });

    return c.json({
      message: 'Job updated successfully',
      job_id: jobId,
      status: status || 'completed'
    });
  } catch (error) {
    ProxyLogger.error('Failed to process webhook', { error: error.message });
    return c.json({ error: 'Failed to process webhook', code: 'WEBHOOK_FAILED', details: error.message }, 500);
  }
});

// =============================================================================
// D1 DATABASE ENDPOINTS (/db/*)
// =============================================================================

// Helper: Validate table name to prevent SQL injection
function isValidTableName(tableName: string): boolean {
  // Only allow alphanumeric, underscores, and hyphens
  return /^[a-zA-Z0-9_-]+$/.test(tableName);
}

// Helper: Validate column names
function isValidColumnName(columnName: string): boolean {
  return /^[a-zA-Z0-9_-]+$/.test(columnName);
}

// Helper: Build WHERE clause from filters
function buildWhereClause(filters: Record<string, any>): { clause: string; params: any[] } {
  const conditions: string[] = [];
  const params: any[] = [];

  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== null && isValidColumnName(key)) {
      conditions.push(`${key} = ?`);
      params.push(value);
    }
  }

  return {
    clause: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
    params
  };
}

// GET /db/schema - List all tables
app.get('/db/schema', async (c) => {
  try {
    if (!c.env.DB) {
      return c.json({ error: 'Database not configured' }, 503);
    }

    const dbService = new DatabaseService(c.env.DB);
    const result = await dbService.query(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
    );

    ProxyLogger.info('DB schema tables listed', { count: result.results.length });

    return c.json({
      tables: result.results.map((r: any) => r.name),
      count: result.results.length,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    ProxyLogger.error('DB schema listing failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Schema listing failed' }, 500);
  }
});

// GET /db/schema/:table - Get table schema
app.get('/db/schema/:table', async (c) => {
  try {
    const table = c.req.param('table');

    if (!isValidTableName(table)) {
      return c.json({ error: 'Invalid table name' }, 400);
    }

    if (!c.env.DB) {
      return c.json({ error: 'Database not configured' }, 503);
    }

    const dbService = new DatabaseService(c.env.DB);
    const result = await dbService.query(`PRAGMA table_info(${table})`);

    if (result.results.length === 0) {
      return c.json({ error: 'Table not found' }, 404);
    }

    ProxyLogger.info('DB table schema retrieved', { table, columnCount: result.results.length });

    return c.json({
      table,
      columns: result.results.map((col: any) => ({
        name: col.name,
        type: col.type,
        nullable: col.notnull === 0,
        default: col.dflt_value,
        primary_key: col.pk === 1
      })),
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    ProxyLogger.error('DB table schema retrieval failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Table schema retrieval failed' }, 500);
  }
});

// GET /db/tables/:table - List rows with filters, pagination, sorting
app.get('/db/tables/:table', async (c) => {
  try {
    const table = c.req.param('table');

    if (!isValidTableName(table)) {
      return c.json({ error: 'Invalid table name' }, 400);
    }

    if (!c.env.DB) {
      return c.json({ error: 'Database not configured' }, 503);
    }

    const limit = parseInt(c.req.query('limit') || '50');
    const offset = parseInt(c.req.query('offset') || '0');
    const sort = c.req.query('sort') || 'rowid';
    const sortDir = c.req.query('sort_dir') || 'asc';

    if (!isValidColumnName(sort)) {
      return c.json({ error: 'Invalid sort column' }, 400);
    }

    if (!['asc', 'desc'].includes(sortDir.toLowerCase())) {
      return c.json({ error: 'Invalid sort direction' }, 400);
    }

    // Extract filter parameters (all query params except pagination/sorting)
    const filters: Record<string, any> = {};
    for (const [key, value] of Object.entries(c.req.query())) {
      if (!['limit', 'offset', 'sort', 'sort_dir'].includes(key) && isValidColumnName(key)) {
        filters[key] = value;
      }
    }

    const { clause, params } = buildWhereClause(filters);
    const dbService = new DatabaseService(c.env.DB);

    // Get total count
    const countResult = await dbService.query(
      `SELECT COUNT(*) as total FROM ${table} ${clause}`,
      params
    );
    const total = (countResult.results[0] as any)?.total || 0;

    // Get rows
    const result = await dbService.query(
      `SELECT * FROM ${table} ${clause} ORDER BY ${sort} ${sortDir.toUpperCase()} LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    ProxyLogger.info('DB rows listed', { table, count: result.results.length, total });

    return c.json({
      table,
      rows: result.results,
      total,
      limit,
      offset,
      applied_filters: filters,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    ProxyLogger.error('DB rows listing failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Rows listing failed' }, 500);
  }
});

// GET /db/tables/:table/:id - Get single row
app.get('/db/tables/:table/:id', async (c) => {
  try {
    const table = c.req.param('table');
    const id = c.req.param('id');

    if (!isValidTableName(table)) {
      return c.json({ error: 'Invalid table name' }, 400);
    }

    if (!c.env.DB) {
      return c.json({ error: 'Database not configured' }, 503);
    }

    const dbService = new DatabaseService(c.env.DB);
    const result = await dbService.query(
      `SELECT * FROM ${table} WHERE rowid = ? OR id = ?`,
      [id, id]
    );

    if (result.results.length === 0) {
      return c.json({ error: 'Row not found' }, 404);
    }

    ProxyLogger.info('DB row retrieved', { table, id });

    return c.json({
      table,
      row: result.results[0],
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    ProxyLogger.error('DB row retrieval failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Row retrieval failed' }, 500);
  }
});

// POST /db/tables/:table - Insert row
app.post('/db/tables/:table', async (c) => {
  try {
    const table = c.req.param('table');

    if (!isValidTableName(table)) {
      return c.json({ error: 'Invalid table name' }, 400);
    }

    if (!c.env.DB) {
      return c.json({ error: 'Database not configured' }, 503);
    }

    const data = await c.req.json();

    if (!data || typeof data !== 'object' || Object.keys(data).length === 0) {
      return c.json({ error: 'Invalid data - must be non-empty object' }, 400);
    }

    // Validate column names
    const columns = Object.keys(data);
    for (const col of columns) {
      if (!isValidColumnName(col)) {
        return c.json({ error: `Invalid column name: ${col}` }, 400);
      }
    }

    const values = Object.values(data);
    const placeholders = values.map(() => '?').join(', ');
    const columnNames = columns.join(', ');

    const dbService = new DatabaseService(c.env.DB);
    const result = await dbService.insert(
      table,
      columns,
      values
    );

    ProxyLogger.info('DB row inserted', { table, rowId: result.lastRowId });

    return c.json({
      success: true,
      table,
      row_id: result.lastRowId,
      inserted_data: data,
      timestamp: new Date().toISOString()
    }, 201);
  } catch (error) {
    ProxyLogger.error('DB row insertion failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Row insertion failed', details: error instanceof Error ? error.message : 'Unknown' }, 500);
  }
});

// PUT /db/tables/:table/:id - Update row
app.put('/db/tables/:table/:id', async (c) => {
  try {
    const table = c.req.param('table');
    const id = c.req.param('id');

    if (!isValidTableName(table)) {
      return c.json({ error: 'Invalid table name' }, 400);
    }

    if (!c.env.DB) {
      return c.json({ error: 'Database not configured' }, 503);
    }

    const data = await c.req.json();

    if (!data || typeof data !== 'object' || Object.keys(data).length === 0) {
      return c.json({ error: 'Invalid data - must be non-empty object' }, 400);
    }

    // Validate column names
    const columns = Object.keys(data);
    for (const col of columns) {
      if (!isValidColumnName(col)) {
        return c.json({ error: `Invalid column name: ${col}` }, 400);
      }
    }

    const dbService = new DatabaseService(c.env.DB);
    const result = await dbService.update(
      table,
      data,
      { rowid: id }
    );

    if (result.changes === 0) {
      return c.json({ error: 'Row not found or no changes made' }, 404);
    }

    ProxyLogger.info('DB row updated', { table, id, changes: result.changes });

    return c.json({
      success: true,
      table,
      row_id: id,
      changes: result.changes,
      updated_data: data,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    ProxyLogger.error('DB row update failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Row update failed', details: error instanceof Error ? error.message : 'Unknown' }, 500);
  }
});

// DELETE /db/tables/:table/:id - Delete row
app.delete('/db/tables/:table/:id', async (c) => {
  try {
    const table = c.req.param('table');
    const id = c.req.param('id');

    if (!isValidTableName(table)) {
      return c.json({ error: 'Invalid table name' }, 400);
    }

    if (!c.env.DB) {
      return c.json({ error: 'Database not configured' }, 503);
    }

    const dbService = new DatabaseService(c.env.DB);
    const result = await dbService.delete(
      table,
      { rowid: id }
    );

    if (result.deleted === 0) {
      return c.json({ error: 'Row not found' }, 404);
    }

    ProxyLogger.info('DB row deleted', { table, id, deleted: result.deleted });

    return c.json({
      success: true,
      table,
      row_id: id,
      deleted: result.deleted,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    ProxyLogger.error('DB row deletion failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Row deletion failed', details: error instanceof Error ? error.message : 'Unknown' }, 500);
  }
});

// POST /db/tables/:table/search - Full-text search
app.post('/db/tables/:table/search', async (c) => {
  try {
    const table = c.req.param('table');

    if (!isValidTableName(table)) {
      return c.json({ error: 'Invalid table name' }, 400);
    }

    if (!c.env.DB) {
      return c.json({ error: 'Database not configured' }, 503);
    }

    const { query, columns, limit = 50, offset = 0 } = await c.req.json();

    if (!query || typeof query !== 'string') {
      return c.json({ error: 'query required (string)' }, 400);
    }

    if (!columns || !Array.isArray(columns) || columns.length === 0) {
      return c.json({ error: 'columns required (array of column names)' }, 400);
    }

    // Validate column names
    for (const col of columns) {
      if (!isValidColumnName(col)) {
        return c.json({ error: `Invalid column name: ${col}` }, 400);
      }
    }

    // Build LIKE conditions for each column
    const conditions = columns.map(col => `${col} LIKE ?`).join(' OR ');
    const params = columns.map(() => `%${query}%`);

    const dbService = new DatabaseService(c.env.DB);
    const result = await dbService.query(
      `SELECT * FROM ${table} WHERE ${conditions} LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    ProxyLogger.info('DB search executed', { table, query, columns, resultCount: result.results.length });

    return c.json({
      table,
      query,
      searched_columns: columns,
      results: result.results,
      count: result.results.length,
      limit,
      offset,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    ProxyLogger.error('DB search failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Search failed', details: error instanceof Error ? error.message : 'Unknown' }, 500);
  }
});

// POST /db/query - Execute custom SQL (READ-ONLY for safety)
app.post('/db/query', async (c) => {
  try {
    if (!c.env.DB) {
      return c.json({ error: 'Database not configured' }, 503);
    }

    const { sql, params = [] } = await c.req.json();

    if (!sql || typeof sql !== 'string') {
      return c.json({ error: 'sql required (string)' }, 400);
    }

    // Security: Only allow SELECT queries
    const trimmedSql = sql.trim().toLowerCase();
    if (!trimmedSql.startsWith('select')) {
      return c.json({ error: 'Only SELECT queries allowed. Use specific endpoints for INSERT/UPDATE/DELETE.' }, 403);
    }

    if (!Array.isArray(params)) {
      return c.json({ error: 'params must be an array' }, 400);
    }

    const dbService = new DatabaseService(c.env.DB);
    const result = await dbService.query(sql, params);

    ProxyLogger.info('DB custom query executed', { resultCount: result.results.length, duration: result.duration });

    return c.json({
      results: result.results,
      count: result.results.length,
      duration_ms: result.duration,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    ProxyLogger.error('DB custom query failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Query execution failed', details: error instanceof Error ? error.message : 'Unknown' }, 500);
  }
});

// GET /db/stats - Database statistics
app.get('/db/stats', async (c) => {
  try {
    if (!c.env.DB) {
      return c.json({ error: 'Database not configured' }, 503);
    }

    const dbService = new DatabaseService(c.env.DB);

    // Get all tables
    const tablesResult = await dbService.query(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
    );

    const tables = tablesResult.results.map((r: any) => r.name);
    const tableStats = [];

    // Get stats for each table
    for (const table of tables) {
      const countResult = await dbService.query(`SELECT COUNT(*) as count FROM ${table}`);
      const count = (countResult.results[0] as any)?.count || 0;
      tableStats.push({ table, row_count: count });
    }

    ProxyLogger.info('DB stats retrieved', { tableCount: tables.length });

    return c.json({
      database: 'D1',
      table_count: tables.length,
      tables: tableStats,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    ProxyLogger.error('DB stats retrieval failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Stats retrieval failed' }, 500);
  }
});

// POST /db/tables/:table/batch - Batch insert
app.post('/db/tables/:table/batch', async (c) => {
  try {
    const table = c.req.param('table');

    if (!isValidTableName(table)) {
      return c.json({ error: 'Invalid table name' }, 400);
    }

    if (!c.env.DB) {
      return c.json({ error: 'Database not configured' }, 503);
    }

    const { rows } = await c.req.json();

    if (!rows || !Array.isArray(rows) || rows.length === 0) {
      return c.json({ error: 'rows required (non-empty array)' }, 400);
    }

    if (rows.length > 100) {
      return c.json({ error: 'Maximum 100 rows per batch' }, 400);
    }

    // Validate first row's column names (all rows should have same structure)
    const columns = Object.keys(rows[0]);
    for (const col of columns) {
      if (!isValidColumnName(col)) {
        return c.json({ error: `Invalid column name: ${col}` }, 400);
      }
    }

    const dbService = new DatabaseService(c.env.DB);
    const insertedIds: number[] = [];
    const errors: any[] = [];

    // Insert each row
    for (let i = 0; i < rows.length; i++) {
      try {
        const row = rows[i];
        const rowColumns = Object.keys(row);
        const rowValues = Object.values(row);

        const result = await dbService.insert(table, rowColumns, rowValues);
        insertedIds.push(result.lastRowId!);
      } catch (error) {
        errors.push({
          row_index: i,
          error: error instanceof Error ? error.message : 'Unknown'
        });
      }
    }

    ProxyLogger.info('DB batch insert completed', { table, inserted: insertedIds.length, errors: errors.length });

    return c.json({
      success: errors.length === 0,
      table,
      inserted_count: insertedIds.length,
      inserted_ids: insertedIds,
      errors: errors.length > 0 ? errors : undefined,
      timestamp: new Date().toISOString()
    }, errors.length === 0 ? 201 : 207);
  } catch (error) {
    ProxyLogger.error('DB batch insert failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Batch insert failed', details: error instanceof Error ? error.message : 'Unknown' }, 500);
  }
});

// POST /db/tables/:table/batch-update - Batch update
app.post('/db/tables/:table/batch-update', async (c) => {
  try {
    const table = c.req.param('table');

    if (!isValidTableName(table)) {
      return c.json({ error: 'Invalid table name' }, 400);
    }

    if (!c.env.DB) {
      return c.json({ error: 'Database not configured' }, 503);
    }

    const { updates } = await c.req.json();

    if (!updates || !Array.isArray(updates) || updates.length === 0) {
      return c.json({ error: 'updates required (non-empty array with { id, data } objects)' }, 400);
    }

    if (updates.length > 100) {
      return c.json({ error: 'Maximum 100 updates per batch' }, 400);
    }

    const dbService = new DatabaseService(c.env.DB);
    let totalChanges = 0;
    const errors: any[] = [];

    // Update each row
    for (let i = 0; i < updates.length; i++) {
      try {
        const { id, data } = updates[i];

        if (!id || !data || typeof data !== 'object') {
          errors.push({
            row_index: i,
            error: 'Invalid update format - requires { id, data }'
          });
          continue;
        }

        const result = await dbService.update(table, data, { rowid: id });
        totalChanges += result.changes;
      } catch (error) {
        errors.push({
          row_index: i,
          id: updates[i].id,
          error: error instanceof Error ? error.message : 'Unknown'
        });
      }
    }

    ProxyLogger.info('DB batch update completed', { table, changes: totalChanges, errors: errors.length });

    return c.json({
      success: errors.length === 0,
      table,
      total_changes: totalChanges,
      errors: errors.length > 0 ? errors : undefined,
      timestamp: new Date().toISOString()
    }, errors.length === 0 ? 200 : 207);
  } catch (error) {
    ProxyLogger.error('DB batch update failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Batch update failed', details: error instanceof Error ? error.message : 'Unknown' }, 500);
  }
});

// POST /db/tables/:table/batch-delete - Batch delete
app.post('/db/tables/:table/batch-delete', async (c) => {
  try {
    const table = c.req.param('table');

    if (!isValidTableName(table)) {
      return c.json({ error: 'Invalid table name' }, 400);
    }

    if (!c.env.DB) {
      return c.json({ error: 'Database not configured' }, 503);
    }

    const { ids } = await c.req.json();

    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return c.json({ error: 'ids required (non-empty array)' }, 400);
    }

    if (ids.length > 100) {
      return c.json({ error: 'Maximum 100 deletions per batch' }, 400);
    }

    const dbService = new DatabaseService(c.env.DB);
    let totalDeleted = 0;
    const errors: any[] = [];

    // Delete each row
    for (let i = 0; i < ids.length; i++) {
      try {
        const id = ids[i];
        const result = await dbService.delete(table, { rowid: id });
        totalDeleted += result.deleted;
      } catch (error) {
        errors.push({
          row_index: i,
          id: ids[i],
          error: error instanceof Error ? error.message : 'Unknown'
        });
      }
    }

    ProxyLogger.info('DB batch delete completed', { table, deleted: totalDeleted, errors: errors.length });

    return c.json({
      success: errors.length === 0,
      table,
      total_deleted: totalDeleted,
      errors: errors.length > 0 ? errors : undefined,
      timestamp: new Date().toISOString()
    }, errors.length === 0 ? 200 : 207);
  } catch (error) {
    ProxyLogger.error('DB batch delete failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Batch delete failed', details: error instanceof Error ? error.message : 'Unknown' }, 500);
  }
});

// =============================================================================
// R2 OBJECT STORAGE ENDPOINTS (/r2/*)
// =============================================================================

// Helper: Validate R2 key name
function isValidR2Key(key: string): boolean {
  // R2 keys can contain most characters, but avoid control characters
  return key.length > 0 && key.length <= 1024 && !/[\x00-\x1F\x7F]/.test(key);
}

// POST /r2/upload - Upload file to R2
app.post('/r2/upload', async (c) => {
  try {
    if (!c.env.R2_BUCKET) {
      return c.json({ error: 'R2 bucket not configured' }, 503);
    }

    const { key, content, content_type = 'application/octet-stream', metadata = {} } = await c.req.json();

    if (!key || typeof key !== 'string') {
      return c.json({ error: 'key required (string)' }, 400);
    }

    if (!isValidR2Key(key)) {
      return c.json({ error: 'Invalid key format' }, 400);
    }

    if (!content) {
      return c.json({ error: 'content required' }, 400);
    }

    // Convert content to appropriate format
    let uploadContent: ArrayBuffer | string;
    if (typeof content === 'string') {
      // Base64 encoded or plain text
      try {
        uploadContent = Uint8Array.from(atob(content), c => c.charCodeAt(0)).buffer;
      } catch {
        // Not base64, treat as plain text
        uploadContent = content;
      }
    } else {
      uploadContent = JSON.stringify(content);
    }

    await c.env.R2_BUCKET.put(key, uploadContent, {
      httpMetadata: { contentType: content_type },
      customMetadata: metadata
    });

    ProxyLogger.info('R2 file uploaded', { key, contentType: content_type });

    return c.json({
      success: true,
      key,
      content_type,
      size: typeof uploadContent === 'string' ? uploadContent.length : uploadContent.byteLength,
      metadata,
      timestamp: new Date().toISOString()
    }, 201);
  } catch (error) {
    ProxyLogger.error('R2 upload failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Upload failed', details: error instanceof Error ? error.message : 'Unknown' }, 500);
  }
});

// GET /r2/files - List files in bucket
app.get('/r2/files', async (c) => {
  try {
    if (!c.env.R2_BUCKET) {
      return c.json({ error: 'R2 bucket not configured' }, 503);
    }

    const prefix = c.req.query('prefix') || '';
    const limit = parseInt(c.req.query('limit') || '1000');
    const cursor = c.req.query('cursor');

    const options: any = { limit, prefix };
    if (cursor) {
      options.cursor = cursor;
    }

    const listed = await c.env.R2_BUCKET.list(options);

    ProxyLogger.info('R2 files listed', { count: listed.objects.length, truncated: listed.truncated });

    return c.json({
      objects: listed.objects.map(obj => ({
        key: obj.key,
        size: obj.size,
        uploaded: obj.uploaded.toISOString(),
        etag: obj.etag,
        http_etag: obj.httpEtag
      })),
      truncated: listed.truncated,
      cursor: listed.cursor,
      delimited_prefixes: listed.delimitedPrefixes,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    ProxyLogger.error('R2 file listing failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'File listing failed' }, 500);
  }
});

// GET /r2/:key - Download file
app.get('/r2/:key', async (c) => {
  try {
    const key = c.req.param('key');

    if (!isValidR2Key(key)) {
      return c.json({ error: 'Invalid key format' }, 400);
    }

    if (!c.env.R2_BUCKET) {
      return c.json({ error: 'R2 bucket not configured' }, 503);
    }

    const object = await c.env.R2_BUCKET.get(key);

    if (!object) {
      return c.json({ error: 'File not found' }, 404);
    }

    ProxyLogger.info('R2 file downloaded', { key, size: object.size });

    const headers: Record<string, string> = {
      'Content-Type': object.httpMetadata?.contentType || 'application/octet-stream',
      'Content-Length': object.size.toString(),
      'ETag': object.httpEtag,
      'Last-Modified': object.uploaded.toUTCString()
    };

    // Add custom metadata as headers
    if (object.customMetadata) {
      for (const [k, v] of Object.entries(object.customMetadata)) {
        headers[`X-Custom-${k}`] = v;
      }
    }

    return new Response(object.body, { headers });
  } catch (error) {
    ProxyLogger.error('R2 file download failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Download failed' }, 500);
  }
});

// HEAD /r2/:key - Get file metadata (DISABLED - R2 not configured)
// app.head('/r2/:key', async (c) => {
//   try {
//     const key = c.req.param('key');
//
//     if (!isValidR2Key(key)) {
//       return c.json({ error: 'Invalid key format' }, 400);
//     }
//
//     if (!c.env.R2_BUCKET) {
//       return c.json({ error: 'R2 bucket not configured' }, 503);
//     }
//
//     const object = await c.env.R2_BUCKET.head(key);
//
//     if (!object) {
//       return c.json({ error: 'File not found' }, 404);
//     }
//
//     ProxyLogger.info('R2 file metadata retrieved', { key, size: object.size });
//
//     const headers: Record<string, string> = {
//       'Content-Type': object.httpMetadata?.contentType || 'application/octet-stream',
//       'Content-Length': object.size.toString(),
//       'ETag': object.httpEtag,
//       'Last-Modified': object.uploaded.toUTCString()
//     };
//
//     return new Response(null, { status: 200, headers });
//   } catch (error) {
//     ProxyLogger.error('R2 metadata retrieval failed', { error: error instanceof Error ? error.message : 'Unknown' });
//     return c.json({ error: 'Metadata retrieval failed' }, 500);
//   }
// });

// DELETE /r2/:key - Delete file
app.delete('/r2/:key', async (c) => {
  try {
    const key = c.req.param('key');

    if (!isValidR2Key(key)) {
      return c.json({ error: 'Invalid key format' }, 400);
    }

    if (!c.env.R2_BUCKET) {
      return c.json({ error: 'R2 bucket not configured' }, 503);
    }

    await c.env.R2_BUCKET.delete(key);

    ProxyLogger.info('R2 file deleted', { key });

    return c.json({
      success: true,
      key,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    ProxyLogger.error('R2 file deletion failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Deletion failed' }, 500);
  }
});

// POST /r2/batch-upload - Upload multiple files
app.post('/r2/batch-upload', async (c) => {
  try {
    if (!c.env.R2_BUCKET) {
      return c.json({ error: 'R2 bucket not configured' }, 503);
    }

    const { files } = await c.req.json();

    if (!files || !Array.isArray(files) || files.length === 0) {
      return c.json({ error: 'files required (non-empty array with { key, content, content_type?, metadata? })' }, 400);
    }

    if (files.length > 50) {
      return c.json({ error: 'Maximum 50 files per batch' }, 400);
    }

    const results: any[] = [];
    const errors: any[] = [];

    for (let i = 0; i < files.length; i++) {
      try {
        const { key, content, content_type = 'application/octet-stream', metadata = {} } = files[i];

        if (!key || !isValidR2Key(key)) {
          errors.push({ file_index: i, key, error: 'Invalid key' });
          continue;
        }

        let uploadContent: ArrayBuffer | string;
        if (typeof content === 'string') {
          try {
            uploadContent = Uint8Array.from(atob(content), c => c.charCodeAt(0)).buffer;
          } catch {
            uploadContent = content;
          }
        } else {
          uploadContent = JSON.stringify(content);
        }

        await c.env.R2_BUCKET!.put(key, uploadContent, {
          httpMetadata: { contentType: content_type },
          customMetadata: metadata
        });

        results.push({ key, size: typeof uploadContent === 'string' ? uploadContent.length : uploadContent.byteLength });
      } catch (error) {
        errors.push({
          file_index: i,
          key: files[i].key,
          error: error instanceof Error ? error.message : 'Unknown'
        });
      }
    }

    ProxyLogger.info('R2 batch upload completed', { uploaded: results.length, errors: errors.length });

    return c.json({
      success: errors.length === 0,
      uploaded_count: results.length,
      uploaded: results,
      errors: errors.length > 0 ? errors : undefined,
      timestamp: new Date().toISOString()
    }, errors.length === 0 ? 201 : 207);
  } catch (error) {
    ProxyLogger.error('R2 batch upload failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Batch upload failed', details: error instanceof Error ? error.message : 'Unknown' }, 500);
  }
});

// POST /r2/batch-delete - Delete multiple files
app.post('/r2/batch-delete', async (c) => {
  try {
    if (!c.env.R2_BUCKET) {
      return c.json({ error: 'R2 bucket not configured' }, 503);
    }

    const { keys } = await c.req.json();

    if (!keys || !Array.isArray(keys) || keys.length === 0) {
      return c.json({ error: 'keys required (non-empty array)' }, 400);
    }

    if (keys.length > 100) {
      return c.json({ error: 'Maximum 100 deletions per batch' }, 400);
    }

    // R2 supports batch delete
    await c.env.R2_BUCKET.delete(keys);

    ProxyLogger.info('R2 batch delete completed', { deleted: keys.length });

    return c.json({
      success: true,
      deleted_count: keys.length,
      deleted_keys: keys,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    ProxyLogger.error('R2 batch delete failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Batch delete failed', details: error instanceof Error ? error.message : 'Unknown' }, 500);
  }
});

// POST /r2/copy/:sourceKey/:destKey - Copy file
app.post('/r2/copy/:sourceKey/:destKey', async (c) => {
  try {
    const sourceKey = c.req.param('sourceKey');
    const destKey = c.req.param('destKey');

    if (!isValidR2Key(sourceKey) || !isValidR2Key(destKey)) {
      return c.json({ error: 'Invalid key format' }, 400);
    }

    if (!c.env.R2_BUCKET) {
      return c.json({ error: 'R2 bucket not configured' }, 503);
    }

    // Get source object
    const sourceObject = await c.env.R2_BUCKET.get(sourceKey);

    if (!sourceObject) {
      return c.json({ error: 'Source file not found' }, 404);
    }

    // Copy to destination
    await c.env.R2_BUCKET.put(destKey, sourceObject.body, {
      httpMetadata: sourceObject.httpMetadata,
      customMetadata: sourceObject.customMetadata
    });

    ProxyLogger.info('R2 file copied', { sourceKey, destKey });

    return c.json({
      success: true,
      source_key: sourceKey,
      dest_key: destKey,
      size: sourceObject.size,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    ProxyLogger.error('R2 copy failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Copy failed', details: error instanceof Error ? error.message : 'Unknown' }, 500);
  }
});

// GET /r2/config - Get bucket configuration info
app.get('/r2/config', async (c) => {
  try {
    if (!c.env.R2_BUCKET) {
      return c.json({ error: 'R2 bucket not configured' }, 503);
    }

    ProxyLogger.info('R2 config retrieved');

    return c.json({
      configured: true,
      bucket_name: 'legal-kb-storage',
      features: {
        upload: true,
        download: true,
        delete: true,
        list: true,
        batch_operations: true,
        copy: true
      },
      limits: {
        max_key_length: 1024,
        max_batch_upload: 50,
        max_batch_delete: 100,
        max_list_limit: 1000
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    ProxyLogger.error('R2 config retrieval failed', { error: error instanceof Error ? error.message : 'Unknown' });
    return c.json({ error: 'Config retrieval failed' }, 500);
  }
});

// Register integration routes (Zettelkasten + Claude Projects + Cloudflare)
const integrationRoutes = new IntegrationRoutesHandler();
integrationRoutes.registerRoutes(app);

export default app;