# Database Integration Guide

This document explains how to integrate databases with the Claude Project Proxy Worker.

## Table of Contents

1. [Overview](#overview)
2. [D1 Database (SQLite)](#d1-database-sqlite)
3. [Hyperdrive (External Databases)](#hyperdrive-external-databases)
4. [Usage Examples](#usage-examples)
5. [Configuration](#configuration)

## Overview

The proxy worker supports multiple database backends:

- **D1**: Cloudflare's serverless SQL database (SQLite-based)
- **Hyperdrive**: Connection pooling for PostgreSQL, MySQL, and other databases

### Database Service

The `DatabaseService` class provides a unified interface for database operations:

```typescript
const dbService = new DatabaseService(env.DB, env.HYPERDRIVE);

// Query
const result = await dbService.query(
  'SELECT * FROM projects WHERE org_id = ?',
  ['f1f8a19a-2cfe-46d4-90ac-7e923275f907']
);

// Execute DDL/DML
await dbService.exec('CREATE TABLE IF NOT EXISTS projects (...)')
```

## D1 Database (SQLite)

### Setup

1. **Create a D1 Database**:
   ```bash
   npx wrangler d1 create claude-project-db
   ```

2. **Get the Database ID** from the output and update `wrangler.jsonc`:
   ```jsonc
   "d1_databases": [
     { "binding": "DB", "database_name": "claude-project-db", "database_id": "YOUR_DATABASE_ID" }
   ]
   ```

3. **Configure environment variable**:
   ```jsonc
   "vars": {
     "DATABASE_TYPE": "d1",
     "DATABASE_ENABLE": "true"
   }
   ```

### D1 Schema Example

Create tables for project knowledge base tracking:

```sql
-- Projects table
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  name TEXT NOT NULL,
  knowledge_size INTEGER DEFAULT 0,
  max_knowledge_size INTEGER DEFAULT 2000000,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(org_id, id)
);

-- Knowledge base documents table
CREATE TABLE IF NOT EXISTS kb_documents (
  uuid TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  org_id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_size INTEGER,
  content_hash TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id) REFERENCES projects(id)
);

-- Rate limiting table (alternative to KV)
CREATE TABLE IF NOT EXISTS rate_limits (
  client_id TEXT NOT NULL,
  window_start TIMESTAMP NOT NULL,
  request_count INTEGER DEFAULT 0,
  PRIMARY KEY (client_id, window_start)
);

-- Cache table (optional, alternative to KV)
CREATE TABLE IF NOT EXISTS response_cache (
  cache_key TEXT PRIMARY KEY,
  response_data TEXT NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

### D1 Usage in Routes

```typescript
// Example: Store KB stats in database
app.post('/api/organizations/:orgId/projects/:projectId/kb/stats-sync', async (c) => {
  const { orgId, projectId } = c.req.param();
  const { knowledge_size, max_knowledge_size } = await c.req.json();

  try {
    const dbService = new DatabaseService(c.env.DB);

    await dbService.query(
      `INSERT INTO projects (id, org_id, knowledge_size, max_knowledge_size)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         knowledge_size = excluded.knowledge_size,
         updated_at = CURRENT_TIMESTAMP`,
      [projectId, orgId, knowledge_size, max_knowledge_size]
    );

    return c.json({ success: true, stored: true });
  } catch (error) {
    ProxyLogger.error('Database sync failed', { error: error.message });
    return c.json({ error: 'Database sync failed' }, 500);
  }
});
```

### D1 Deployment

```bash
# Deploy with D1 database
npm run deploy

# Monitor local D1
npm run dev

# Query D1 in production
npx wrangler d1 execute claude-project-db --remote --command "SELECT * FROM projects LIMIT 10"
```

## Hyperdrive (External Databases)

### Supported Databases

- PostgreSQL 10+
- MySQL 5.7+
- MariaDB 10.2+
- PlanetScale (MySQL compatible)

### Setup

1. **Create a Hyperdrive Configuration**:
   ```bash
   npx wrangler hyperdrive create claude-db-pool \
     --connection-string="postgresql://user:password@host.rds.amazonaws.com:5432/dbname"
   ```

2. **Get the Hyperdrive ID** and update `wrangler.jsonc`:
   ```jsonc
   "hyperdrive": [
     { "binding": "HYPERDRIVE", "id": "YOUR_HYPERDRIVE_ID" }
   ]
   ```

3. **Configure environment variables**:
   ```jsonc
   "vars": {
     "DATABASE_TYPE": "postgresql",
     "DATABASE_ENABLE": "true",
     "DATABASE_URL": "postgresql://user:password@host:5432/dbname"
   }
   ```

### PostgreSQL Schema Example

```sql
-- Create schema for Claude projects
CREATE SCHEMA IF NOT EXISTS claude_projects;

-- Organizations table
CREATE TABLE claude_projects.organizations (
  org_id UUID PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Projects table
CREATE TABLE claude_projects.projects (
  id UUID PRIMARY KEY,
  org_id UUID NOT NULL REFERENCES claude_projects.organizations(org_id),
  name VARCHAR(255) NOT NULL,
  knowledge_size BIGINT DEFAULT 0,
  max_knowledge_size BIGINT DEFAULT 2000000,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Knowledge base documents
CREATE TABLE claude_projects.kb_documents (
  uuid UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES claude_projects.projects(id),
  org_id UUID NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  file_size BIGINT,
  content_hash VARCHAR(64),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create indexes for performance
CREATE INDEX idx_projects_org_id ON claude_projects.projects(org_id);
CREATE INDEX idx_kb_documents_project_id ON claude_projects.kb_documents(project_id);
CREATE INDEX idx_kb_documents_created_at ON claude_projects.kb_documents(created_at DESC);
```

### Hyperdrive Usage Example

```typescript
// Note: Hyperdrive requires additional SQL client library
// This is a placeholder for future implementation

class HyperdriveService {
  constructor(private hyperdrive: Hyperdrive) {}

  async query(sql: string, params?: any[]): Promise<any> {
    // Implementation depends on database type
    // Requires adding pg or mysql2 library
    throw new Error('Hyperdrive requires database client library');
  }
}
```

## Usage Examples

### Example 1: Track KB Document Uploads

```typescript
app.post('/api/organizations/:orgId/projects/:projectId/docs/track', async (c) => {
  const { orgId, projectId } = c.req.param();
  const { uuid, file_name, file_size } = await c.req.json();

  try {
    const dbService = new DatabaseService(c.env.DB);

    await dbService.query(
      `INSERT INTO kb_documents (uuid, project_id, org_id, file_name, file_size)
       VALUES (?, ?, ?, ?, ?)`,
      [uuid, projectId, orgId, file_name, file_size]
    );

    return c.json({
      success: true,
      tracked: true,
      uuid,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    return c.json({ error: 'Tracking failed' }, 500);
  }
});
```

### Example 2: Query Project Statistics

```typescript
app.get('/api/organizations/:orgId/projects/:projectId/stats-db', async (c) => {
  const { orgId, projectId } = c.req.param();

  try {
    const dbService = new DatabaseService(c.env.DB);

    const result = await dbService.query(
      `SELECT
         COUNT(*) as total_documents,
         SUM(file_size) as total_size,
         MAX(created_at) as last_upload
       FROM kb_documents
       WHERE project_id = ? AND org_id = ?`,
      [projectId, orgId]
    );

    return c.json({
      project_id: projectId,
      org_id: orgId,
      database_stats: result.results[0]
    });
  } catch (error) {
    return c.json({ error: 'Query failed' }, 500);
  }
});
```

## Configuration

### Environment Variables

| Variable | Type | Required | Description |
|----------|------|----------|-------------|
| `DATABASE_TYPE` | string | No | `d1`, `postgresql`, `mysql`, `hyperdrive` |
| `DATABASE_ENABLE` | string | No | `true` or `false` |
| `DATABASE_URL` | string | No | Connection string for Hyperdrive |

### Wrangler Configuration Template

```jsonc
{
  "d1_databases": [
    { "binding": "DB", "database_name": "claude-project-db", "database_id": "YOUR_ID" }
  ],
  "hyperdrive": [
    { "binding": "HYPERDRIVE", "id": "YOUR_HYPERDRIVE_ID" }
  ],
  "vars": {
    "DATABASE_TYPE": "d1",
    "DATABASE_ENABLE": "true"
  }
}
```

### Testing Database Connection

```typescript
// Add to /health endpoint
if (c.env.DB && c.env.DATABASE_ENABLE === 'true') {
  try {
    const result = await c.env.DB.prepare('SELECT 1').first();
    health.database = { status: 'healthy', type: 'D1' };
  } catch (error) {
    health.database = { status: 'error', type: 'D1', error: error.message };
  }
}
```

## Next Steps

1. Choose your database backend (D1 for simplicity, Hyperdrive for scale)
2. Create and configure your database
3. Update `wrangler.jsonc` with binding IDs
4. Implement schema migration strategy
5. Add database routes to proxy worker
6. Test locally with `npm run dev`
7. Deploy with `npm run deploy`

## Monitoring

View database-related logs:

```bash
# Local logs
npm run dev

# Production logs
npx wrangler tail --format pretty | grep -i database
```

## Troubleshooting

### D1 Connection Issues

```bash
# Test D1 connection
npx wrangler d1 execute claude-project-db --local --command "SELECT 1"

# View D1 logs
npx wrangler tail --format pretty
```

### Hyperdrive Connection Issues

- Verify connection string format
- Check firewall rules allow Cloudflare IPs
- Confirm database credentials
- Test with `psql` or `mysql` client from same network

### Performance Optimization

- Use connection pooling (Hyperdrive handles this)
- Create appropriate indexes
- Cache frequently queried data in KV
- Implement pagination for large result sets
