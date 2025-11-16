# D1 Database & R2 Storage Endpoints

Comprehensive guide for the newly added D1 database and R2 object storage endpoints.

## Table of Contents
- [D1 Database Endpoints](#d1-database-endpoints)
- [R2 Storage Endpoints](#r2-storage-endpoints)
- [Authentication](#authentication)
- [Configuration Requirements](#configuration-requirements)

---

## Authentication

All endpoints follow the same authentication pattern as the existing `/kb/*` endpoints:

- **IP Whitelist**: Requests from whitelisted IPs are automatically authorized
- **Bearer Token**: Requests with valid bearer token bypass IP whitelist
- **Headers**: Include `Authorization: Bearer YOUR_TOKEN` if not using IP whitelist

---

## D1 Database Endpoints

### Schema Operations

#### GET /db/schema - List All Tables

Lists all non-system tables in the D1 database.

**Request:**
```bash
curl -X GET "https://your-worker.workers.dev/db/schema" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

**Response:**
```json
{
  "tables": ["users", "documents", "audit_logs"],
  "count": 3,
  "timestamp": "2025-11-13T21:30:00.000Z"
}
```

---

#### GET /db/schema/:table - Get Table Schema

Retrieves detailed schema information for a specific table.

**Request:**
```bash
curl -X GET "https://your-worker.workers.dev/db/schema/users" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

**Response:**
```json
{
  "table": "users",
  "columns": [
    {
      "name": "id",
      "type": "INTEGER",
      "nullable": false,
      "default": null,
      "primary_key": true
    },
    {
      "name": "email",
      "type": "TEXT",
      "nullable": false,
      "default": null,
      "primary_key": false
    },
    {
      "name": "created_at",
      "type": "DATETIME",
      "nullable": true,
      "default": "CURRENT_TIMESTAMP",
      "primary_key": false
    }
  ],
  "timestamp": "2025-11-13T21:30:00.000Z"
}
```

---

### CRUD Operations

#### POST /db/tables/:table - Insert Row

Inserts a new row into the specified table.

**Request:**
```bash
curl -X POST "https://your-worker.workers.dev/db/tables/users" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "email": "user@example.com",
    "name": "John Doe",
    "age": 30
  }'
```

**Response (201 Created):**
```json
{
  "success": true,
  "table": "users",
  "row_id": 123,
  "inserted_data": {
    "email": "user@example.com",
    "name": "John Doe",
    "age": 30
  },
  "timestamp": "2025-11-13T21:30:00.000Z"
}
```

---

#### GET /db/tables/:table - List Rows

Lists rows with filtering, pagination, and sorting.

**Query Parameters:**
- `limit` (default: 50): Number of rows to return
- `offset` (default: 0): Pagination offset
- `sort` (default: "rowid"): Column to sort by
- `sort_dir` (default: "asc"): Sort direction ("asc" or "desc")
- Any column name: Filter by exact match (e.g., `?status=active`)

**Request:**
```bash
# Basic list
curl -X GET "https://your-worker.workers.dev/db/tables/users?limit=10&offset=0" \
  -H "Authorization: Bearer YOUR_TOKEN"

# With filters
curl -X GET "https://your-worker.workers.dev/db/tables/users?status=active&limit=20&sort=created_at&sort_dir=desc" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

**Response:**
```json
{
  "table": "users",
  "rows": [
    {
      "id": 1,
      "email": "user@example.com",
      "name": "John Doe",
      "age": 30,
      "status": "active",
      "created_at": "2025-11-13T21:00:00.000Z"
    }
  ],
  "total": 100,
  "limit": 10,
  "offset": 0,
  "applied_filters": {
    "status": "active"
  },
  "timestamp": "2025-11-13T21:30:00.000Z"
}
```

---

#### GET /db/tables/:table/:id - Get Single Row

Retrieves a single row by ID (rowid or id column).

**Request:**
```bash
curl -X GET "https://your-worker.workers.dev/db/tables/users/123" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

**Response:**
```json
{
  "table": "users",
  "row": {
    "id": 123,
    "email": "user@example.com",
    "name": "John Doe",
    "age": 30,
    "created_at": "2025-11-13T21:00:00.000Z"
  },
  "timestamp": "2025-11-13T21:30:00.000Z"
}
```

**Response (404 Not Found):**
```json
{
  "error": "Row not found"
}
```

---

#### PUT /db/tables/:table/:id - Update Row

Updates an existing row by ID.

**Request:**
```bash
curl -X PUT "https://your-worker.workers.dev/db/tables/users/123" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Jane Doe",
    "age": 31
  }'
```

**Response:**
```json
{
  "success": true,
  "table": "users",
  "row_id": "123",
  "changes": 1,
  "updated_data": {
    "name": "Jane Doe",
    "age": 31
  },
  "timestamp": "2025-11-13T21:30:00.000Z"
}
```

**Response (404 Not Found):**
```json
{
  "error": "Row not found or no changes made"
}
```

---

#### DELETE /db/tables/:table/:id - Delete Row

Deletes a row by ID.

**Request:**
```bash
curl -X DELETE "https://your-worker.workers.dev/db/tables/users/123" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

**Response:**
```json
{
  "success": true,
  "table": "users",
  "row_id": "123",
  "deleted": 1,
  "timestamp": "2025-11-13T21:30:00.000Z"
}
```

**Response (404 Not Found):**
```json
{
  "error": "Row not found"
}
```

---

### Search Operations

#### POST /db/tables/:table/search - Full-Text Search

Searches for text across specified columns using SQL LIKE.

**Request:**
```bash
curl -X POST "https://your-worker.workers.dev/db/tables/users/search" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "query": "john",
    "columns": ["name", "email"],
    "limit": 20,
    "offset": 0
  }'
```

**Response:**
```json
{
  "table": "users",
  "query": "john",
  "searched_columns": ["name", "email"],
  "results": [
    {
      "id": 1,
      "email": "john@example.com",
      "name": "John Doe"
    },
    {
      "id": 2,
      "email": "johnsmith@example.com",
      "name": "John Smith"
    }
  ],
  "count": 2,
  "limit": 20,
  "offset": 0,
  "timestamp": "2025-11-13T21:30:00.000Z"
}
```

---

#### POST /db/query - Execute Custom SQL

Executes a custom SELECT query (write operations not allowed for security).

**Request:**
```bash
curl -X POST "https://your-worker.workers.dev/db/query" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "sql": "SELECT COUNT(*) as total FROM users WHERE age > ?",
    "params": [25]
  }'
```

**Response:**
```json
{
  "results": [
    {
      "total": 42
    }
  ],
  "count": 1,
  "duration_ms": 12,
  "timestamp": "2025-11-13T21:30:00.000Z"
}
```

**Response (403 Forbidden - for INSERT/UPDATE/DELETE):**
```json
{
  "error": "Only SELECT queries allowed. Use specific endpoints for INSERT/UPDATE/DELETE."
}
```

---

#### GET /db/stats - Database Statistics

Retrieves statistics about all tables.

**Request:**
```bash
curl -X GET "https://your-worker.workers.dev/db/stats" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

**Response:**
```json
{
  "database": "D1",
  "table_count": 3,
  "tables": [
    {
      "table": "users",
      "row_count": 150
    },
    {
      "table": "documents",
      "row_count": 1200
    },
    {
      "table": "audit_logs",
      "row_count": 5000
    }
  ],
  "timestamp": "2025-11-13T21:30:00.000Z"
}
```

---

### Batch Operations

#### POST /db/tables/:table/batch - Batch Insert

Inserts multiple rows at once (max 100 rows per batch).

**Request:**
```bash
curl -X POST "https://your-worker.workers.dev/db/tables/users/batch" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "rows": [
      {
        "email": "user1@example.com",
        "name": "User One",
        "age": 25
      },
      {
        "email": "user2@example.com",
        "name": "User Two",
        "age": 30
      },
      {
        "email": "user3@example.com",
        "name": "User Three",
        "age": 35
      }
    ]
  }'
```

**Response (201 Created - all successful):**
```json
{
  "success": true,
  "table": "users",
  "inserted_count": 3,
  "inserted_ids": [124, 125, 126],
  "timestamp": "2025-11-13T21:30:00.000Z"
}
```

**Response (207 Multi-Status - partial success):**
```json
{
  "success": false,
  "table": "users",
  "inserted_count": 2,
  "inserted_ids": [124, 125],
  "errors": [
    {
      "row_index": 2,
      "error": "UNIQUE constraint failed: users.email"
    }
  ],
  "timestamp": "2025-11-13T21:30:00.000Z"
}
```

---

#### POST /db/tables/:table/batch-update - Batch Update

Updates multiple rows at once (max 100 rows per batch).

**Request:**
```bash
curl -X POST "https://your-worker.workers.dev/db/tables/users/batch-update" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "updates": [
      {
        "id": 123,
        "data": {
          "status": "inactive"
        }
      },
      {
        "id": 124,
        "data": {
          "status": "inactive"
        }
      }
    ]
  }'
```

**Response:**
```json
{
  "success": true,
  "table": "users",
  "total_changes": 2,
  "timestamp": "2025-11-13T21:30:00.000Z"
}
```

---

#### POST /db/tables/:table/batch-delete - Batch Delete

Deletes multiple rows at once (max 100 rows per batch).

**Request:**
```bash
curl -X POST "https://your-worker.workers.dev/db/tables/users/batch-delete" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "ids": [123, 124, 125]
  }'
```

**Response:**
```json
{
  "success": true,
  "table": "users",
  "total_deleted": 3,
  "timestamp": "2025-11-13T21:30:00.000Z"
}
```

---

## R2 Storage Endpoints

### File Operations

#### POST /r2/upload - Upload File

Uploads a file to R2 storage.

**Content can be:**
- Base64 encoded string (automatically detected and decoded)
- Plain text string
- JSON object (will be stringified)

**Request:**
```bash
# Upload plain text
curl -X POST "https://your-worker.workers.dev/r2/upload" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "key": "documents/readme.txt",
    "content": "This is a plain text file",
    "content_type": "text/plain",
    "metadata": {
      "author": "John Doe",
      "version": "1.0"
    }
  }'

# Upload base64 encoded binary
curl -X POST "https://your-worker.workers.dev/r2/upload" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "key": "images/logo.png",
    "content": "iVBORw0KGgoAAAANSUhEUgAA...(base64 string)",
    "content_type": "image/png"
  }'
```

**Response (201 Created):**
```json
{
  "success": true,
  "key": "documents/readme.txt",
  "content_type": "text/plain",
  "size": 25,
  "metadata": {
    "author": "John Doe",
    "version": "1.0"
  },
  "timestamp": "2025-11-13T21:30:00.000Z"
}
```

---

#### GET /r2/files - List Files

Lists files in the R2 bucket with pagination.

**Query Parameters:**
- `prefix`: Filter by key prefix (e.g., "documents/")
- `limit` (default: 1000): Max files to return
- `cursor`: Pagination cursor from previous response

**Request:**
```bash
# List all files
curl -X GET "https://your-worker.workers.dev/r2/files" \
  -H "Authorization: Bearer YOUR_TOKEN"

# List with prefix filter
curl -X GET "https://your-worker.workers.dev/r2/files?prefix=documents/&limit=100" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

**Response:**
```json
{
  "objects": [
    {
      "key": "documents/readme.txt",
      "size": 1024,
      "uploaded": "2025-11-13T21:00:00.000Z",
      "etag": "abc123...",
      "http_etag": "\"abc123...\""
    },
    {
      "key": "documents/guide.pdf",
      "size": 50000,
      "uploaded": "2025-11-13T20:00:00.000Z",
      "etag": "def456...",
      "http_etag": "\"def456...\""
    }
  ],
  "truncated": false,
  "cursor": null,
  "delimited_prefixes": [],
  "timestamp": "2025-11-13T21:30:00.000Z"
}
```

---

#### GET /r2/:key - Download File

Downloads a file from R2 storage.

**Request:**
```bash
curl -X GET "https://your-worker.workers.dev/r2/documents/readme.txt" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -o readme.txt
```

**Response:**
- Returns file content with appropriate Content-Type header
- Custom metadata returned as `X-Custom-*` headers
- Response headers include: Content-Type, Content-Length, ETag, Last-Modified

**Response (404 Not Found):**
```json
{
  "error": "File not found"
}
```

---

#### HEAD /r2/:key - Get File Metadata

Retrieves file metadata without downloading content.

**Request:**
```bash
curl -X HEAD "https://your-worker.workers.dev/r2/documents/readme.txt" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

**Response Headers:**
```
HTTP/1.1 200 OK
Content-Type: text/plain
Content-Length: 1024
ETag: "abc123..."
Last-Modified: Wed, 13 Nov 2025 21:00:00 GMT
```

---

#### DELETE /r2/:key - Delete File

Deletes a file from R2 storage.

**Request:**
```bash
curl -X DELETE "https://your-worker.workers.dev/r2/documents/readme.txt" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

**Response:**
```json
{
  "success": true,
  "key": "documents/readme.txt",
  "timestamp": "2025-11-13T21:30:00.000Z"
}
```

---

### Batch Operations

#### POST /r2/batch-upload - Batch Upload

Uploads multiple files at once (max 50 files per batch).

**Request:**
```bash
curl -X POST "https://your-worker.workers.dev/r2/batch-upload" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "files": [
      {
        "key": "docs/file1.txt",
        "content": "Content 1",
        "content_type": "text/plain"
      },
      {
        "key": "docs/file2.txt",
        "content": "Content 2",
        "content_type": "text/plain"
      },
      {
        "key": "docs/file3.txt",
        "content": "Content 3",
        "content_type": "text/plain"
      }
    ]
  }'
```

**Response (201 Created - all successful):**
```json
{
  "success": true,
  "uploaded_count": 3,
  "uploaded": [
    {
      "key": "docs/file1.txt",
      "size": 9
    },
    {
      "key": "docs/file2.txt",
      "size": 9
    },
    {
      "key": "docs/file3.txt",
      "size": 9
    }
  ],
  "timestamp": "2025-11-13T21:30:00.000Z"
}
```

**Response (207 Multi-Status - partial success):**
```json
{
  "success": false,
  "uploaded_count": 2,
  "uploaded": [
    {
      "key": "docs/file1.txt",
      "size": 9
    },
    {
      "key": "docs/file2.txt",
      "size": 9
    }
  ],
  "errors": [
    {
      "file_index": 2,
      "key": "docs/file3.txt",
      "error": "Invalid key format"
    }
  ],
  "timestamp": "2025-11-13T21:30:00.000Z"
}
```

---

#### POST /r2/batch-delete - Batch Delete

Deletes multiple files at once (max 100 files per batch).

**Request:**
```bash
curl -X POST "https://your-worker.workers.dev/r2/batch-delete" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "keys": [
      "docs/file1.txt",
      "docs/file2.txt",
      "docs/file3.txt"
    ]
  }'
```

**Response:**
```json
{
  "success": true,
  "deleted_count": 3,
  "deleted_keys": [
    "docs/file1.txt",
    "docs/file2.txt",
    "docs/file3.txt"
  ],
  "timestamp": "2025-11-13T21:30:00.000Z"
}
```

---

### Advanced Operations

#### POST /r2/copy/:sourceKey/:destKey - Copy File

Copies a file within the R2 bucket.

**Request:**
```bash
curl -X POST "https://your-worker.workers.dev/r2/copy/docs/original.txt/backup/copy.txt" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

**Response:**
```json
{
  "success": true,
  "source_key": "docs/original.txt",
  "dest_key": "backup/copy.txt",
  "size": 1024,
  "timestamp": "2025-11-13T21:30:00.000Z"
}
```

**Response (404 Not Found):**
```json
{
  "error": "Source file not found"
}
```

---

#### GET /r2/config - Get Bucket Configuration

Retrieves information about the R2 bucket configuration.

**Request:**
```bash
curl -X GET "https://your-worker.workers.dev/r2/config" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

**Response:**
```json
{
  "configured": true,
  "bucket_name": "legal-kb-storage",
  "features": {
    "upload": true,
    "download": true,
    "delete": true,
    "list": true,
    "batch_operations": true,
    "copy": true
  },
  "limits": {
    "max_key_length": 1024,
    "max_batch_upload": 50,
    "max_batch_delete": 100,
    "max_list_limit": 1000
  },
  "timestamp": "2025-11-13T21:30:00.000Z"
}
```

---

## Error Responses

All endpoints return consistent error responses:

### 400 Bad Request
```json
{
  "error": "Invalid table name"
}
```

### 401 Unauthorized
```json
{
  "error": "Unauthorized - invalid or missing authentication"
}
```

### 403 Forbidden
```json
{
  "error": "Only SELECT queries allowed. Use specific endpoints for INSERT/UPDATE/DELETE."
}
```

### 404 Not Found
```json
{
  "error": "Row not found"
}
```

### 500 Internal Server Error
```json
{
  "error": "Row insertion failed",
  "details": "UNIQUE constraint failed: users.email"
}
```

### 503 Service Unavailable
```json
{
  "error": "Database not configured"
}
```

---

## Configuration Requirements

### wrangler.jsonc Setup

**D1 Database:**
```jsonc
"d1_databases": [
  { "binding": "DB", "database_name": "legal_knowledge_base", "database_id": "YOUR_DB_ID" }
]
```

**R2 Bucket:**
```jsonc
"r2_buckets": [
  { "binding": "R2_BUCKET", "bucket_name": "legal-kb-storage" }
]
```

### Creating Resources

**Create D1 Database:**
```bash
npx wrangler d1 create legal_knowledge_base
# Copy the database_id to wrangler.jsonc
```

**Create R2 Bucket:**
```bash
npx wrangler r2 bucket create legal-kb-storage
# Bucket name automatically matches wrangler.jsonc
```

### Environment Variables

**Required (in wrangler.jsonc vars):**
- `DATABASE_ENABLE`: Set to "true" to enable database operations
- `DATABASE_TYPE`: Set to "d1" for D1 database
- `ENABLE_IP_WHITELIST`: Set to "true" to enable IP filtering
- `ALLOWED_IPS`: Comma-separated list of whitelisted IPs

**Optional Secrets (set with `npx wrangler secret put`):**
- `PROXY_API_KEY`: Bearer token for authentication

---

## Security Features

1. **SQL Injection Prevention**:
   - All table and column names validated with regex
   - Parameterized queries for all user input
   - Custom SQL limited to SELECT queries only

2. **Input Validation**:
   - Table names: alphanumeric, underscore, hyphen only
   - Column names: alphanumeric, underscore, hyphen only
   - R2 keys: max 1024 chars, no control characters

3. **Rate Limiting**:
   - Same rate limits as `/kb/*` endpoints
   - Configurable via `RATE_LIMIT_REQUESTS` and `RATE_LIMIT_WINDOW`

4. **Authentication**:
   - IP whitelist support
   - Bearer token authentication
   - Same auth middleware as existing endpoints

5. **Batch Operation Limits**:
   - D1: Max 100 rows per batch (insert/update/delete)
   - R2: Max 50 uploads per batch, 100 deletes per batch

---

## Performance Considerations

1. **Pagination**: Use `limit` and `offset` for large datasets
2. **Filtering**: Apply filters at query level, not in application
3. **Batch Operations**: Preferred for multiple operations (reduces round trips)
4. **R2 Listing**: Use `prefix` parameter to narrow down file searches
5. **Custom Queries**: Optimize SQL for performance, use indexes

---

## Testing Checklist

Before deploying:

1. ✅ Verify D1 database exists and is accessible
2. ✅ Verify R2 bucket exists and is accessible
3. ✅ Test IP whitelist authentication
4. ✅ Test bearer token authentication
5. ✅ Test each CRUD endpoint with valid data
6. ✅ Test error cases (404, 400, 403, 503)
7. ✅ Test batch operations with multiple items
8. ✅ Test pagination with large datasets
9. ✅ Test R2 upload with different content types
10. ✅ Test R2 download and verify content integrity

---

## Next Steps

1. **Create R2 Bucket**: Run `npx wrangler r2 bucket create legal-kb-storage`
2. **Deploy Worker**: Run `npm run deploy` or `./deploy.sh`
3. **Test Endpoints**: Use the curl examples above to verify functionality
4. **Monitor Logs**: Run `npx wrangler tail` to watch real-time logs
5. **Set Up Tables**: Create your D1 tables using `/db/query` or Wrangler CLI

---

**Last Updated**: 2025-11-13
**Worker Version**: 3.1.0
**Added Features**: D1 Database CRUD + R2 Object Storage
