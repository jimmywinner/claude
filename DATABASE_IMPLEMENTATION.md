# Database Implementation Guide - Complete CRUD Operations

This guide shows how to use the new database endpoints to create, read, update, and delete data from your D1 database.

## Quick Start (5 Minutes)

### 1. Enable Database in Worker Configuration

Update `wrangler.jsonc`:

```jsonc
{
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "legal_knowledge_base",
      "database_id": "e56e6c3d-13ac-4932-82e5-b98ff8e781d9"
    }
  ],
  "vars": {
    "DATABASE_TYPE": "d1",
    "DATABASE_ENABLE": "true"
  }
}
```

### 2. Deploy Worker

```bash
npm run deploy
```

### 3. Initialize Database Schema

```bash
curl -X POST https://claude-project-proxy.authorityandbrand.workers.dev/db/init
```

Response:
```json
{
  "success": true,
  "message": "Database schema initialized",
  "tables": ["projects", "case_documents", "cases", "document_audit_log"]
}
```

---

## API Endpoints Reference

### Projects Management

#### Create Project
```bash
curl -X POST https://claude-project-proxy.authorityandbrand.workers.dev/db/projects \
  -H "Content-Type: application/json" \
  -d '{
    "org_id": "f1f8a19a-2cfe-46d4-90ac-7e923275f907",
    "name": "Nguyen Legal Case DB"
  }'
```

Response:
```json
{
  "project_id": "550e8400-e29b-41d4-a716-446655440000",
  "org_id": "f1f8a19a-2cfe-46d4-90ac-7e923275f907",
  "name": "Nguyen Legal Case DB",
  "created": true
}
```

#### Get All Projects
```bash
curl https://claude-project-proxy.authorityandbrand.workers.dev/db/projects/f1f8a19a-2cfe-46d4-90ac-7e923275f907
```

Response:
```json
{
  "projects": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "org_id": "f1f8a19a-2cfe-46d4-90ac-7e923275f907",
      "name": "Nguyen Legal Case DB",
      "knowledge_size": 0,
      "max_knowledge_size": 2000000,
      "project_status": "active",
      "created_at": "2025-11-12T15:30:00.000Z",
      "updated_at": "2025-11-12T15:30:00.000Z"
    }
  ],
  "count": 1
}
```

#### Update Project (IMPORTANT - Database Update)
```bash
curl -X PUT https://claude-project-proxy.authorityandbrand.workers.dev/db/projects/550e8400-e29b-41d4-a716-446655440000 \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Updated Project Name",
    "knowledge_size": 277731,
    "project_status": "archived"
  }'
```

Response:
```json
{
  "project_id": "550e8400-e29b-41d4-a716-446655440000",
  "updated": true,
  "changes": 1,
  "message": "Project updated successfully"
}
```

---

### Cases Management

#### Create Case
```bash
curl -X POST https://claude-project-proxy.authorityandbrand.workers.dev/db/cases \
  -H "Content-Type: application/json" \
  -d '{
    "org_id": "f1f8a19a-2cfe-46d4-90ac-7e923275f907",
    "case_name": "Foreclosure Case - Nguyen v. Bank",
    "jurisdiction": "Texas"
  }'
```

Response:
```json
{
  "case_id": "660e8400-e29b-41d4-a716-446655440001",
  "case_name": "Foreclosure Case - Nguyen v. Bank",
  "created": true
}
```

#### Get Cases by Organization
```bash
curl https://claude-project-proxy.authorityandbrand.workers.dev/db/cases/f1f8a19a-2cfe-46d4-90ac-7e923275f907
```

Response:
```json
{
  "cases": [
    {
      "case_id": "660e8400-e29b-41d4-a716-446655440001",
      "org_id": "f1f8a19a-2cfe-46d4-90ac-7e923275f907",
      "case_name": "Foreclosure Case - Nguyen v. Bank",
      "case_status": "open",
      "jurisdiction": "Texas",
      "created_at": "2025-11-12T15:35:00.000Z",
      "updated_at": "2025-11-12T15:35:00.000Z"
    }
  ],
  "count": 1
}
```

#### Update Case Status (IMPORTANT - Database Update)
```bash
curl -X PUT https://claude-project-proxy.authorityandbrand.workers.dev/db/cases/660e8400-e29b-41d4-a716-446655440001 \
  -H "Content-Type: application/json" \
  -d '{
    "case_status": "settled",
    "case_name": "Foreclosure Case - Nguyen v. Bank (SETTLED)"
  }'
```

Response:
```json
{
  "case_id": "660e8400-e29b-41d4-a716-446655440001",
  "updated": true,
  "status": "settled",
  "message": "Case updated successfully"
}
```

---

### Documents Management

#### Create Document Record
```bash
curl -X POST https://claude-project-proxy.authorityandbrand.workers.dev/db/documents \
  -H "Content-Type: application/json" \
  -d '{
    "project_id": "550e8400-e29b-41d4-a716-446655440000",
    "org_id": "f1f8a19a-2cfe-46d4-90ac-7e923275f907",
    "file_name": "loan-agreement.pdf",
    "file_path": "case-001-support-loan-docs/loan-agreement-uuid.pdf",
    "document_type": "loan_agreement",
    "case_id": "660e8400-e29b-41d4-a716-446655440001",
    "category": "support"
  }'
```

Response:
```json
{
  "uuid": "770e8400-e29b-41d4-a716-446655440002",
  "file_name": "loan-agreement.pdf",
  "created": true
}
```

#### Get Case Documents
```bash
# Get all documents for a case
curl "https://claude-project-proxy.authorityandbrand.workers.dev/db/documents/660e8400-e29b-41d4-a716-446655440001"

# Filter by category
curl "https://claude-project-proxy.authorityandbrand.workers.dev/db/documents/660e8400-e29b-41d4-a716-446655440001?category=support"
```

Response:
```json
{
  "documents": [
    {
      "uuid": "770e8400-e29b-41d4-a716-446655440002",
      "project_id": "550e8400-e29b-41d4-a716-446655440000",
      "org_id": "f1f8a19a-2cfe-46d4-90ac-7e923275f907",
      "file_name": "loan-agreement.pdf",
      "file_path": "case-001-support-loan-docs/loan-agreement-uuid.pdf",
      "document_type": "loan_agreement",
      "case_id": "660e8400-e29b-41d4-a716-446655440001",
      "category": "support",
      "created_at": "2025-11-12T15:40:00.000Z",
      "updated_at": "2025-11-12T15:40:00.000Z"
    }
  ],
  "count": 1
}
```

#### Update Document Metadata (IMPORTANT - Database Update)
```bash
curl -X PUT https://claude-project-proxy.authorityandbrand.workers.dev/db/documents/770e8400-e29b-41d4-a716-446655440002 \
  -H "Content-Type: application/json" \
  -H "X-User-ID: user@example.com" \
  -d '{
    "document_type": "promissory_note",
    "file_size": 245632,
    "content_hash": "abc123def456"
  }'
```

Response:
```json
{
  "uuid": "770e8400-e29b-41d4-a716-446655440002",
  "updated": true,
  "changes": 1,
  "message": "Document metadata updated"
}
```

#### Delete Document
```bash
curl -X DELETE https://claude-project-proxy.authorityandbrand.workers.dev/db/documents/770e8400-e29b-41d4-a716-446655440002 \
  -H "X-User-ID: user@example.com"
```

Response:
```json
{
  "uuid": "770e8400-e29b-41d4-a716-446655440002",
  "deleted": true,
  "message": "Document deleted (audit logged)"
}
```

---

### Audit Trail

#### Get Document Audit Log
```bash
curl "https://claude-project-proxy.authorityandbrand.workers.dev/db/audit/770e8400-e29b-41d4-a716-446655440002"
```

Response:
```json
{
  "audit_log": [
    {
      "id": 1,
      "document_id": "770e8400-e29b-41d4-a716-446655440002",
      "action": "UPDATE",
      "user_id": "user@example.com",
      "changes": "{\"document_type\":\"promissory_note\"}",
      "timestamp": "2025-11-12T15:45:00.000Z"
    },
    {
      "id": 2,
      "document_id": "770e8400-e29b-41d4-a716-446655440002",
      "action": "DELETE",
      "user_id": "user@example.com",
      "changes": null,
      "timestamp": "2025-11-12T15:46:00.000Z"
    }
  ],
  "count": 2
}
```

---

### Database Health Check

```bash
curl https://claude-project-proxy.authorityandbrand.workers.dev/db/health
```

Response:
```json
{
  "database": "healthy",
  "status": "connected",
  "timestamp": "2025-11-12T15:50:00.000Z"
}
```

---

## Real-World Workflow Examples

### Workflow 1: Complete Case Management

```bash
# 1. Create a project
PROJECT_ID=$(curl -s -X POST https://claude-project-proxy.authorityandbrand.workers.dev/db/projects \
  -H "Content-Type: application/json" \
  -d '{"org_id":"f1f8a19a-2cfe-46d4-90ac-7e923275f907","name":"Case Management"}' | jq -r .project_id)

# 2. Create a case
CASE_ID=$(curl -s -X POST https://claude-project-proxy.authorityandbrand.workers.dev/db/cases \
  -H "Content-Type: application/json" \
  -d '{"org_id":"f1f8a19a-2cfe-46d4-90ac-7e923275f907","case_name":"Foreclosure Case","jurisdiction":"Texas"}' | jq -r .case_id)

# 3. Upload document metadata
DOC_ID=$(curl -s -X POST https://claude-project-proxy.authorityandbrand.workers.dev/db/documents \
  -H "Content-Type: application/json" \
  -d "{\"project_id\":\"$PROJECT_ID\",\"org_id\":\"f1f8a19a-2cfe-46d4-90ac-7e923275f907\",\"file_name\":\"loan.pdf\",\"file_path\":\"case-001/loan.pdf\",\"document_type\":\"loan_agreement\",\"case_id\":\"$CASE_ID\",\"category\":\"support\"}" | jq -r .uuid)

# 4. Update document after processing
curl -X PUT https://claude-project-proxy.authorityandbrand.workers.dev/db/documents/$DOC_ID \
  -H "Content-Type: application/json" \
  -H "X-User-ID: processor@example.com" \
  -d '{"file_size": 245632, "content_hash": "abc123"}'

# 5. Get all documents for case
curl "https://claude-project-proxy.authorityandbrand.workers.dev/db/documents/$CASE_ID"

# 6. Check audit trail
curl "https://claude-project-proxy.authorityandbrand.workers.dev/db/audit/$DOC_ID"

# 7. Update case status
curl -X PUT https://claude-project-proxy.authorityandbrand.workers.dev/db/cases/$CASE_ID \
  -H "Content-Type: application/json" \
  -d '{"case_status": "settled"}'
```

### Workflow 2: Batch Document Processing

```bash
#!/bin/bash

# Process multiple documents for a case
CASE_ID="660e8400-e29b-41d4-a716-446655440001"
PROJECT_ID="550e8400-e29b-41d4-a716-446655440000"

# Documents to process
DOCS=("loan-agreement.pdf" "promissory-note.pdf" "credit-report.pdf")
CATEGORIES=("support" "evidence" "support")

for i in "${!DOCS[@]}"; do
  FILE="${DOCS[$i]}"
  CATEGORY="${CATEGORIES[$i]}"

  # Create document record
  DOC_ID=$(curl -s -X POST https://claude-project-proxy.authorityandbrand.workers.dev/db/documents \
    -H "Content-Type: application/json" \
    -d "{
      \"project_id\":\"$PROJECT_ID\",
      \"org_id\":\"f1f8a19a-2cfe-46d4-90ac-7e923275f907\",
      \"file_name\":\"$FILE\",
      \"file_path\":\"case-001/$CATEGORY/$FILE\",
      \"document_type\":\"processed\",
      \"case_id\":\"$CASE_ID\",
      \"category\":\"$CATEGORY\"
    }" | jq -r .uuid)

  echo "Created document: $DOC_ID for $FILE"
done

# Get summary
curl -s "https://claude-project-proxy.authorityandbrand.workers.dev/db/documents/$CASE_ID" | jq '.count'
```

---

## Database Schema

### Projects Table
```sql
CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  name TEXT NOT NULL,
  knowledge_size INTEGER DEFAULT 0,
  max_knowledge_size INTEGER DEFAULT 2000000,
  project_status TEXT DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

### Cases Table
```sql
CREATE TABLE cases (
  case_id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  case_name TEXT NOT NULL,
  case_status TEXT DEFAULT 'open',
  jurisdiction TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

### Case Documents Table
```sql
CREATE TABLE case_documents (
  uuid TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  org_id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_path TEXT,
  file_size INTEGER,
  document_type TEXT,
  case_id TEXT,
  category TEXT,
  content_hash TEXT,
  uploaded_by TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id) REFERENCES projects(id)
);
```

### Document Audit Log Table
```sql
CREATE TABLE document_audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id TEXT NOT NULL,
  action TEXT NOT NULL,
  user_id TEXT,
  changes TEXT,
  timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

---

## Advanced Features

### Transactions

For operations that need to be atomic:

```typescript
// In your route handler
await dbService.transaction(async (db) => {
  // Create project
  const projectResult = await db.insert('projects', { ... });

  // Create case
  const caseResult = await db.insert('cases', { ... });

  // Create document
  const docResult = await db.insert('case_documents', { ... });

  // All succeed or all rollback
  return { projectResult, caseResult, docResult };
});
```

### Complex Queries

```bash
# Get all documents by category
curl "https://proxy.workers.dev/custom-query" \
  -H "Content-Type: application/json" \
  -d '{
    "query": "SELECT category, COUNT(*) as count FROM case_documents WHERE case_id = ? GROUP BY category",
    "params": ["CASE_ID"]
  }'
```

### Performance Optimization

The schema includes indexes on:
- `projects.org_id` - Fast org filtering
- `case_documents.project_id` - Fast project queries
- `case_documents.case_id` - Fast case queries
- `case_documents.category` - Fast category filtering
- `cases.org_id` - Fast org queries

---

## Testing

### Local Testing

```bash
# Start local worker
npm run dev

# Initialize schema
curl -X POST http://localhost:8787/db/init

# Create test project
curl -X POST http://localhost:8787/db/projects \
  -H "Content-Type: application/json" \
  -d '{"org_id":"test-org","name":"Test Project"}'
```

### Error Handling

All endpoints return appropriate HTTP status codes:
- `200` - Success
- `201` - Created
- `400` - Bad request
- `404` - Not found
- `500` - Server error

Example error response:
```json
{
  "error": "Project not found"
}
```

---

## Next Steps

1. ✅ Deploy the worker with database endpoints
2. ✅ Initialize the database schema
3. ✅ Start creating/updating records
4. ✅ Integrate with R2 for file storage
5. ⏭️ Add more complex queries as needed

---

## Troubleshooting

### Database Connection Fails
```bash
# Check database is enabled
curl https://proxy.workers.dev/db/health

# Check wrangler.jsonc has DATABASE_ENABLE="true"
# Check D1 database ID is correct
```

### Schema Initialization Fails
```bash
# Run in local environment first
npm run dev
curl -X POST http://localhost:8787/db/init

# Check logs for specific SQL errors
```

### Updates Not Persisting
```bash
# Verify updated_at timestamps change
# Check audit log for the document
curl https://proxy.workers.dev/db/audit/DOC_ID

# Ensure proper JSON formatting in PUT body
```
