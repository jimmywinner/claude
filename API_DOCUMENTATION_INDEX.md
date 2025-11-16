# Claude.ai API Documentation Index

## File Upload Endpoint Documentation

This directory contains comprehensive documentation for the Claude.ai file upload endpoint and related APIs.

### Main Documentation

#### 1. **CLAUDE_FILE_UPLOAD_ENDPOINT.md** (734 lines, 20KB)
   Complete, production-ready documentation covering:
   
   - **Request Body Parameters** - All fields with types and constraints
   - **Supported File Types** - Markdown, JSON, HTML, CSV, code files, etc.
   - **Upload Methods** - JSON POST, Multipart, Base64 encoding
   - **Response Format** - Success (200/201) and error responses (400-500)
   - **Optional Flags & Options** - Status workflow, categories, tags, metadata
   - **Rate Limiting** - 100 req/hour per IP, constraints
   - **Authentication** - Session cookies, optional API keys, IP whitelist
   - **Usage Examples** - cURL, Python, JavaScript implementations
   - **Related Endpoints** - Document CRUD, KB operations
   - **Best Practices** - Security, performance, monitoring
   - **Troubleshooting** - Common issues and solutions
   - **Summary Table** - Quick reference of all aspects

#### 2. **FILE_UPLOAD_QUICK_REFERENCE.md** (187 lines, 3.5KB)
   Quick-lookup guide for developers:
   
   - TL;DR with basic cURL example
   - Minimum required parameters
   - Full parameter list
   - Parameter value options
   - Response format
   - Error codes
   - Common code patterns (Python, JavaScript)
   - Related endpoints
   - Tips and best practices

### Endpoint Details

**Endpoint**: `POST https://claude.ai/api/organizations/{org_id}/projects/{project_id}/docs`

**Proxy Route**: `/api/organizations/{org_id}/projects/{project_id}/docs`

**Authentication**: Session cookie (`sessionKey={token}`)

**Content-Type**: `application/json`

### Quick Start

**Minimal upload:**
```bash
curl -X POST https://claude.ai/api/organizations/{org_id}/projects/{project_id}/docs \
  -H "Content-Type: application/json" \
  -H "Cookie: sessionKey={token}" \
  -d '{
    "file_name": "document.md",
    "content": "Document content..."
  }'
```

**With full metadata:**
```json
{
  "file_name": "document.md",
  "content": "Content here...",
  "tags": ["tag1", "tag2"],
  "status": "active",
  "category": "analysis",
  "priority": "high",
  "metadata": {
    "custom_key": "value"
  }
}
```

### Key Parameters

| Parameter | Required | Type | Purpose |
|-----------|----------|------|---------|
| `file_name` | YES | string | Document filename |
| `content` | YES | string | Document content/body |
| `tags` | NO | array | Categorization labels |
| `status` | NO | string | Document state (draft/active/archived/final) |
| `category` | NO | string | Organization category |
| `priority` | NO | string | Importance level (low/medium/high) |
| `metadata` | NO | object | Custom metadata fields |

### Response

**Success (HTTP 200/201):**
```json
{
  "uuid": "550e8400-e29b-41d4-a716-446655440000",
  "file_name": "document.md",
  "content": "...",
  "size": 1024,
  "tags": [],
  "status": "active",
  "category": "general",
  "priority": "medium",
  "metadata": {},
  "created_at": "2025-11-12T10:30:45.123Z",
  "updated_at": "2025-11-12T10:30:45.123Z"
}
```

### Error Codes

- **400** - Missing required fields or invalid values
- **401** - Invalid/expired session token
- **404** - Project not found
- **413** - Payload too large (>10MB)
- **429** - Rate limited (100 req/hour)
- **500** - Server error

### Related Endpoints

**Document Management:**
- `GET /organizations/{org_id}/projects/{project_id}/docs` - List
- `POST /organizations/{org_id}/projects/{project_id}/docs` - Create
- `GET /organizations/{org_id}/projects/{project_id}/docs/{doc_id}` - Get
- `PATCH /organizations/{org_id}/projects/{project_id}/docs/{doc_id}` - Update
- `DELETE /organizations/{org_id}/projects/{project_id}/docs/{doc_id}` - Delete

**Knowledge Base (Alternative):**
- `POST /kb/docs` - Upload KB document
- `POST /kb/docs/append` - Append content
- `POST /kb/catalog/categorize` - Bulk categorize
- `POST /kb/catalog/tag` - Bulk tag
- `POST /kb/batch-append` - Batch operations

### File Type Support

**Text-Based (Fully Supported):**
- Markdown (`.md`, `.markdown`)
- Plain text (`.txt`)
- JSON (`.json`)
- HTML (`.html`, `.htm`)
- XML (`.xml`)
- CSV (`.csv`)
- Code (`.py`, `.js`, `.ts`, etc.)

**Binary (Limited Support):**
- PDF, DOCX, ZIP (May require base64 encoding)

### Rate Limits

- **100 requests per hour** per IP
- **~10 MB** per document
- **30 second** timeout per request
- **Unlimited** documents per project

### Authentication

**Required:**
```
Cookie: sessionKey={CLAUDE_SESSION_TOKEN}
```

**Recommended:**
```
Cookie: lastActiveOrg={CLAUDE_ORG_ID}
```

**Optional (Proxy):**
```
X-API-Key: {PROXY_API_KEY}
Authorization: Bearer {token}
```

### Implementation Examples

**Python:**
```python
import requests

response = requests.post(
    f"https://claude.ai/api/organizations/{org_id}/projects/{project_id}/docs",
    headers={"Content-Type": "application/json", "Cookie": f"sessionKey={token}"},
    json={"file_name": "doc.md", "content": "Content..."}
)
doc = response.json()
```

**JavaScript:**
```javascript
const response = await fetch(
  `https://claude.ai/api/organizations/${orgId}/projects/${projectId}/docs`,
  {
    method: "POST",
    headers: {"Content-Type": "application/json", "Cookie": `sessionKey=${token}`},
    body: JSON.stringify({file_name: "doc.md", content: "Content..."})
  }
);
const doc = await response.json();
```

### Best Practices

1. Always include `file_name` and `content`
2. Use meaningful filenames with dates if relevant
3. Set status to `'active'` for published content
4. Categorize documents consistently
5. Use tags for flexible filtering
6. Implement retry logic for rate limiting
7. Monitor `X-RateLimit-Remaining` header
8. Validate input before uploading
9. Log uploads for auditing
10. Cache session tokens securely

### Troubleshooting

**"file_name and content required"** → Add both required fields
**"Invalid status value"** → Use: draft, active, archived, or final
**"Unauthorized"** → Check session token validity
**"Project not found"** → Verify org_id and project_id
**"Rate limit exceeded"** → Wait for X-RateLimit-Reset, use batch uploads
**"Request timeout"** → Split large documents, increase timeout

### Research Sources

- **Codebase**: Claude API Proxy v3.0.0 (`claude-project-proxy`)
- **Analysis Depth**: Comprehensive (source code + working implementation)
- **Documentation**: Production-ready with 5+ code examples
- **Last Updated**: 2025-11-12

---

## Document Navigation

1. **Start here** → `FILE_UPLOAD_QUICK_REFERENCE.md` (3.5KB, 5 min read)
2. **Deep dive** → `CLAUDE_FILE_UPLOAD_ENDPOINT.md` (20KB, 20 min read)
3. **Implementation** → Examples in both documents
4. **Troubleshooting** → Section 11 in main documentation

---

**Maintained by**: Claude Code  
**Status**: Production Ready  
**Last Verified**: 2025-11-12
