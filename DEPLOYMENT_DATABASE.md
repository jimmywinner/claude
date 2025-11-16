# Database Deployment Guide

Complete step-by-step guide to deploy the database-enabled Claude Project Proxy Worker.

---

## Prerequisites

✅ Already have:
- Cloudflare account with D1 database configured
- Claude Project Proxy worker code
- Node.js 18+ installed
- wrangler CLI installed

---

## Step 1: Configure D1 Database Binding

Update `wrangler.jsonc` in the project root:

```jsonc
{
  "name": "claude-project-proxy",
  "main": "src/index.ts",
  "compatibility_date": "2025-10-21",

  // Add D1 database binding
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "legal_knowledge_base",
      "database_id": "f1539990-06a4-4b77-8391-3ea3da53bac7"
    }
  ],

  "vars": {
    "CLOUDFLARE_ACCOUNT_ID": "e105d76aa6c851abdbd13d34d901cc7c",
    "ENVIRONMENT": "production",
    "ENABLE_IP_WHITELIST": "true",
    "ALLOWED_IPS": "104.10.167.7,2600:1702:5230:3000:b0f3:703a:b335:71a5",
    "ALLOWED_ORIGINS": "https://claude.ai,https://authorityandbrand.com,http://localhost:3000",

    // Database configuration
    "DATABASE_TYPE": "d1",
    "DATABASE_ENABLE": "true"
  },

  // Keep existing KV bindings
  "kv_namespaces": [
    { "binding": "RATE_LIMITER", "id": "218feb2f99f94812974eff20bd70fc17", "preview_id": "218feb2f99f94812974eff20bd70fc17" },
    { "binding": "CACHE_STORE", "id": "9537e81fbdb3435a822aaee6a811ef9b", "preview_id": "9537e81fbdb3435a822aaee6a811ef9b" }
  ]
}
```

**Note**: Replace `database_id` with your actual D1 database ID from the infrastructure review.

---

## Step 2: Verify Code Changes

The worker code now includes:

✅ Enhanced `DatabaseService` class with:
- `query()` - SELECT operations
- `insert()` - CREATE operations
- `update()` - PATCH operations
- `delete()` - DELETE operations
- `exec()` - Schema creation/migrations
- `transaction()` - Atomic operations

✅ New database routes:
- `/db/init` - Initialize schema
- `/db/projects` - Project CRUD
- `/db/cases` - Case CRUD
- `/db/documents` - Document CRUD
- `/db/audit` - Audit trail
- `/db/health` - Health check

Check the updated code:
```bash
grep -c "class DatabaseService" src/index.ts
# Should output: 1

grep -c "app.post('/db/" src/index.ts
# Should output: 4+ (multiple database routes)
```

---

## Step 3: Test Locally

### Start Local Development Server

```bash
npm run dev
```

You should see:
```
⛅ wrangler dev
✨ Compiled successfully
⚡ Listening on http://localhost:8787
```

### Initialize Database Schema

```bash
curl -X POST http://localhost:8787/db/init
```

Expected response:
```json
{
  "success": true,
  "message": "Database schema initialized",
  "tables": ["projects", "case_documents", "cases", "document_audit_log"]
}
```

### Test Create Operation

```bash
curl -X POST http://localhost:8787/db/projects \
  -H "Content-Type: application/json" \
  -d '{
    "org_id": "f1f8a19a-2cfe-46d4-90ac-7e923275f907",
    "name": "Test Project"
  }'
```

Expected response:
```json
{
  "project_id": "550e8400-e29b-41d4-a716-446655440000",
  "org_id": "f1f8a19a-2cfe-46d4-90ac-7e923275f907",
  "name": "Test Project",
  "created": true
}
```

### Test Read Operation

```bash
curl http://localhost:8787/db/projects/f1f8a19a-2cfe-46d4-90ac-7e923275f907
```

### Test Update Operation

```bash
curl -X PUT http://localhost:8787/db/projects/550e8400-e29b-41d4-a716-446655440000 \
  -H "Content-Type: application/json" \
  -d '{"name": "Updated Project Name"}'
```

Expected response:
```json
{
  "project_id": "550e8400-e29b-41d4-a716-446655440000",
  "updated": true,
  "changes": 1,
  "message": "Project updated successfully"
}
```

### Test Health Check

```bash
curl http://localhost:8787/db/health
```

Expected response:
```json
{
  "database": "healthy",
  "status": "connected",
  "timestamp": "2025-11-12T21:00:00.000Z"
}
```

---

## Step 4: Deploy to Production

### Verify Configuration

```bash
# Check wrangler.jsonc is correct
cat wrangler.jsonc | grep -A 5 "d1_databases"

# Verify DATABASE_ENABLE is set
cat wrangler.jsonc | grep DATABASE_ENABLE
```

### Deploy Worker

```bash
npm run deploy
```

You should see:
```
✨ Compiled successfully
⬇ Installing dependencies...
✌ Created new service, deployments at:
  https://claude-project-proxy.authorityandbrand.workers.dev/
```

### Verify Deployment

Wait 30 seconds, then test the live endpoint:

```bash
# Check worker is running
curl https://claude-project-proxy.authorityandbrand.workers.dev/db/health
```

Expected response:
```json
{
  "database": "healthy",
  "status": "connected",
  "timestamp": "2025-11-12T21:05:00.000Z"
}
```

### Initialize Production Database

**IMPORTANT**: Only run this once!

```bash
curl -X POST https://claude-project-proxy.authorityandbrand.workers.dev/db/init
```

---

## Step 5: Verify Live Database Operations

### Create Test Project in Production

```bash
curl -X POST https://claude-project-proxy.authorityandbrand.workers.dev/db/projects \
  -H "Content-Type: application/json" \
  -d '{
    "org_id": "f1f8a19a-2cfe-46d4-90ac-7e923275f907",
    "name": "Production Test Project"
  }'
```

### Create Test Case

```bash
curl -X POST https://claude-project-proxy.authorityandbrand.workers.dev/db/cases \
  -H "Content-Type: application/json" \
  -d '{
    "org_id": "f1f8a19a-2cfe-46d4-90ac-7e923275f907",
    "case_name": "Nguyen v. Bank - Foreclosure",
    "jurisdiction": "Texas"
  }'
```

### Create Test Document

```bash
curl -X POST https://claude-project-proxy.authorityandbrand.workers.dev/db/documents \
  -H "Content-Type: application/json" \
  -d '{
    "project_id": "YOUR_PROJECT_ID",
    "org_id": "f1f8a19a-2cfe-46d4-90ac-7e923275f907",
    "file_name": "evidence.pdf",
    "file_path": "case-001-evidence-criminal/evidence.pdf",
    "document_type": "evidence",
    "case_id": "YOUR_CASE_ID",
    "category": "evidence"
  }'
```

### Test Update Operation in Production

```bash
curl -X PUT https://claude-project-proxy.authorityandbrand.workers.dev/db/projects/YOUR_PROJECT_ID \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Updated Production Project",
    "knowledge_size": 500000
  }'
```

Expected:
```json
{
  "project_id": "...",
  "updated": true,
  "changes": 1,
  "message": "Project updated successfully"
}
```

---

## Step 6: Enable Database Replication (Recommended)

For high availability, enable read replication:

```bash
# Enable replication on production database
npx wrangler d1 enable-replication legal_knowledge_base \
  --remote \
  --mode=bundled
```

---

## Step 7: Monitor Deployment

### View Live Logs

```bash
npx wrangler tail --format pretty
```

Look for:
- `Database query executed`
- `Database insert executed`
- `Database update executed`

### Check Error Logs

```bash
npx wrangler tail --format pretty | grep error
```

---

## Step 8: Backup Strategy

### Manual Backup to R2

```bash
# Export database
npx wrangler d1 execute legal_knowledge_base --remote \
  --command ".dump" > legal_knowledge_base_$(date +%Y%m%d_%H%M%S).sql

# Upload to R2 (if you have R2 CLI set up)
# Or manually upload via Cloudflare Dashboard
```

### Automated Daily Backups (Optional)

Add to a cron job:
```bash
#!/bin/bash
BACKUP_FILE="legal_knowledge_base_$(date +\%Y\%m\%d_%H\%M\%S).sql"
npx wrangler d1 execute legal_knowledge_base --remote --command ".dump" > "$BACKUP_FILE"

# Upload to R2
aws s3 cp "$BACKUP_FILE" s3://your-backup-bucket/d1/ --region auto
```

---

## Troubleshooting

### Database Connection Error

**Error**: `No database configured`

**Fix**: Verify in `wrangler.jsonc`:
```jsonc
"d1_databases": [
  { "binding": "DB", "database_name": "...", "database_id": "..." }
]
```

And:
```jsonc
"vars": {
  "DATABASE_ENABLE": "true"
}
```

### Schema Initialization Fails

**Error**: `Database initialization failed`

**Fix**:
1. Check if schema already exists
2. Run locally first: `npm run dev` then `curl -X POST http://localhost:8787/db/init`
3. Check `wrangler tail` for SQL errors

### Updates Not Persisting

**Error**: Data updates succeed locally but not in production

**Fix**:
1. Verify D1 database ID in `wrangler.jsonc` is correct
2. Check database is not read-only
3. Verify sufficient database size quota

### Slow Updates

**Issue**: Updates take > 1 second

**Fix**:
1. Check indexes are created (run `/db/init` only once)
2. Monitor with `npm run dev` to see query times
3. Check D1 database size and usage

---

## Next Steps After Deployment

1. ✅ Integrate R2 for file storage (see R2_INTEGRATION.md)
2. ✅ Add more complex queries as needed
3. ✅ Set up monitoring dashboard
4. ✅ Enable automated backups
5. ✅ Create migration scripts for schema updates

---

## Rollback Plan

If you need to rollback:

```bash
# Redeploy previous version
git checkout HEAD~1
npm run deploy

# Or manually from Cloudflare Dashboard:
# Workers & Pages > claude-project-proxy > Deployments > Rollback
```

---

## Performance Checklist

After deployment, verify:

- [ ] `/db/health` returns `healthy`
- [ ] Create operations complete in < 100ms
- [ ] Read operations complete in < 50ms
- [ ] Update operations complete in < 100ms
- [ ] No errors in `wrangler tail`
- [ ] Database size is growing as expected
- [ ] Audit log captures all changes

---

## Success Criteria

Your deployment is successful when:

✅ `curl /db/health` returns `connected`
✅ Create project returns project_id
✅ Read projects returns array of projects
✅ Update project shows `updated: true`
✅ Delete document logs to audit trail
✅ All operations appear in `wrangler tail`

---

**Ready to proceed?** Run the deployment now or contact support if you hit any issues.
