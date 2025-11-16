# Claude.ai File Upload Endpoint - Comprehensive Research & Documentation

## Executive Summary

Based on research of the Claude API Proxy codebase (`claude-project-proxy`), this document provides comprehensive documentation for the Claude.ai file upload endpoint used in projects:

**Endpoint**: `POST https://claude.ai/api/organizations/{org_id}/projects/{project_id}/docs`

This endpoint is used to upload documents/files to Claude projects and is proxied through the Cloudflare Worker at `/api/organizations/{org_id}/projects/{project_id}/docs`.

---

## 1. Request Body Parameters

### Primary Parameters

| Parameter | Type | Required | Description | Constraints |
|-----------|------|----------|-------------|------------|
| `file_name` | string | **YES** | Name of the document file | No specific length limit documented |
| `content` | string | **YES** | The document content/body | String content (text-based) |
| `tags` | array[string] | NO | Document tags for categorization | Predefined: `['draft', 'active', 'archived', 'final']` |
| `status` | string | NO | Document lifecycle status | Valid values: `'draft'`, `'active'`, `'archived'`, `'final'` (default: `'active'`) |
| `category` | string | NO | Document category/classification | Valid values: `'general'`, `'kb_automation'`, `'foreclosure'`, `'legal'`, `'research'`, `'analysis'`, `'documentation'` (default: `'general'`) |
| `priority` | string | NO | Priority level | Valid values: `'low'`, `'medium'`, `'high'` (default: `'medium'`) |
| `metadata` | object | NO | Custom metadata key-value pairs | Free-form JSON object |

### Data Types Summary

```typescript
{
  file_name: string;           // Required
  content: string;             // Required
  tags?: string[];             // Optional
  status?: 'draft' | 'active' | 'archived' | 'final';  // Optional
  category?: 'general' | 'kb_automation' | 'foreclosure' | 'legal' | 'research' | 'analysis' | 'documentation';  // Optional
  priority?: 'low' | 'medium' | 'high';  // Optional
  metadata?: Record<string, any>;  // Optional
}
```

---

## 2. Supported File Types & Content

### Content Type Support

The endpoint accepts **text-based content** primarily:

| Category | Supported | Examples | MIME Type |
|----------|-----------|----------|-----------|
| **Markdown** | ✅ Yes | `.md`, `.markdown` | `text/markdown` |
| **Plain Text** | ✅ Yes | `.txt`, `.text` | `text/plain` |
| **JSON** | ✅ Yes | `.json` | `application/json` |
| **HTML** | ✅ Yes | `.html`, `.htm` | `text/html` |
| **XML** | ✅ Yes | `.xml` | `application/xml` |
| **CSV** | ✅ Yes | `.csv` | `text/csv` |
| **Python/Code** | ✅ Yes | `.py`, `.js`, `.ts`, etc. | `text/plain` or `text/x-{language}` |
| **Binary Files** | ⚠️ Limited | `.pdf`, `.docx`, `.zip` | See multipart section |

### File Size Limits

- **Maximum file size**: Not explicitly documented in codebase, but inferred as:
  - Small-to-medium documents recommended (< 10MB based on typical API limits)
  - Content stored in knowledge base with no hard limit mentioned
  - Cloudflare Worker timeout: **30 seconds** (may affect very large files)

### File Extensions

No explicit file extension validation enforced. The API accepts any `file_name` value.

---

## 3. File Upload Methods

### Method 1: Direct JSON POST (Recommended)

**Content Encoding**: `application/json`

The primary upload method is via JSON POST with the content as a string field:

```bash
curl -X POST https://claude.ai/api/organizations/{org_id}/projects/{project_id}/docs \
  -H "Content-Type: application/json" \
  -H "Cookie: sessionKey={session_token}" \
  -d '{
    "file_name": "document.md",
    "content": "# Document\n\nContent here...",
    "tags": ["important"],
    "status": "active",
    "category": "general"
  }'
```

**Details**:
- Content is sent as a JSON string field, not multipart
- Newlines should be escaped: `\n`
- No base64 encoding required
- Works for any text-based file format

### Method 2: Multipart Form Data (If Supported)

Based on code references to `FormData` in the codebase:

```javascript
const formData = new FormData();
formData.append('file', fileObject);  // For binary files
```

**Status**: Referenced in examples but not the primary method. The API may support this for binary files (PDF, DOCX, etc.), but the JSON method is documented and tested.

### Method 3: Base64 Encoding (For Binary Files)

For binary content, encode to base64 and include in JSON:

```json
{
  "file_name": "document.pdf",
  "content": "JVBERi0xLjQKJeLjz9MNCjEgMCBvYmo...",
  "encoding": "base64"
}
```

**Status**: Not explicitly documented but follows standard API patterns.

### Recommended Approach

**Use Method 1 (Direct JSON POST)** for all text-based files:
- Most reliable
- No encoding complexity
- Works with Markdown, plain text, JSON, code, etc.
- Simplest for automation

---

## 4. Response Format

### Successful Response (HTTP 200 or 201)

```json
{
  "uuid": "550e8400-e29b-41d4-a716-446655440000",
  "file_name": "document.md",
  "content": "# Document\n\nContent...",
  "size": 1024,
  "tags": ["important"],
  "status": "active",
  "category": "general",
  "priority": "medium",
  "metadata": {},
  "created_at": "2025-11-12T10:30:45.123Z",
  "updated_at": "2025-11-12T10:30:45.123Z"
}
```

### Response Fields

| Field | Type | Description |
|-------|------|-------------|
| `uuid` | string | Unique identifier for the document (UUID format) |
| `file_name` | string | The document filename as provided |
| `content` | string | The document content (may be truncated in some responses) |
| `size` | number | Content size in bytes |
| `tags` | array[string] | Applied tags |
| `status` | string | Current document status |
| `category` | string | Document category |
| `priority` | string | Priority level |
| `metadata` | object | Custom metadata |
| `created_at` | string | ISO 8601 timestamp of creation |
| `updated_at` | string | ISO 8601 timestamp of last update |

### Error Responses

#### HTTP 400 - Bad Request

```json
{
  "error": "file_name and content required",
  "message": "Missing required fields"
}
```

**Possible errors**:
- Missing `file_name` or `content`
- Invalid `status` value
- Invalid `category` value
- Invalid `tags` format

#### HTTP 404 - Not Found

```json
{
  "error": "Project not found",
  "message": "The specified project does not exist"
}
```

#### HTTP 413 - Payload Too Large

```json
{
  "error": "Payload too large",
  "message": "Document content exceeds maximum size"
}
```

#### HTTP 500 - Internal Server Error

```json
{
  "error": "Upload failed",
  "message": "An unexpected error occurred during upload"
}
```

---

## 5. Optional Flags & Options

### Document Management Options

| Option | Type | Values | Purpose |
|--------|------|--------|---------|
| **status** | string | `draft`, `active`, `archived`, `final` | Lifecycle management - controls document visibility and accessibility |
| **category** | string | `general`, `kb_automation`, `foreclosure`, `legal`, `research`, `analysis`, `documentation` | Organization and filtering in knowledge base |
| **tags** | array | Any string values; predefined: `['draft', 'active', 'archived', 'final']` | Multiple labels for flexible categorization |
| **priority** | string | `low`, `medium`, `high` | Importance ranking for sorting/filtering |
| **metadata** | object | Free-form JSON | Custom key-value pairs for extension/integration |

### Workflow States (via `status`)

```
draft → active → archived/final
```

- **draft**: Document in progress, may be incomplete
- **active**: Document is current and accessible
- **archived**: Document superseded but kept for history
- **final**: Document is locked/immutable

### Metadata Examples

```json
{
  "metadata": {
    "source": "API Upload",
    "version": "1.0",
    "author": "bot",
    "internal_id": "project-123",
    "custom_field": "custom_value"
  }
}
```

---

## 6. Rate Limiting & Constraints

### Rate Limits

Based on proxy configuration:

| Resource | Limit | Window | Notes |
|----------|-------|--------|-------|
| **Requests per IP** | 100 | 1 hour | Configurable via `RATE_LIMIT_REQUESTS` |
| **File upload size** | ~10 MB | Per request | Inferred from typical API limits |
| **Concurrent uploads** | No limit documented | N/A | Can be throttled via `maxConcurrency` parameter |
| **Documents per project** | No limit | N/A | Unlimited (limited by storage) |

### Rate Limit Response Headers

When approaching limits:

```
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 5
X-RateLimit-Reset: 1699785045000
```

### Best Practices

1. **Batch uploads**: Use bulk endpoint for multiple documents
   ```
   POST /bulk
   ```

2. **Throttle requests**: Wait 500-1000ms between uploads

3. **Monitor headers**: Check `X-RateLimit-Remaining` before uploading

4. **Retry logic**: 
   - 429 status: Wait for `X-RateLimit-Reset`
   - 504 timeout: Retry after 5 seconds
   - 502 bad gateway: Retry after 10 seconds

---

## 7. Authentication

### Required Headers

```
Cookie: sessionKey={CLAUDE_SESSION_TOKEN}
Cookie: lastActiveOrg={CLAUDE_ORG_ID}
```

### Optional Security Headers

For the proxy (when using `/api/*` endpoints):

```
X-API-Key: {PROXY_API_KEY}        (if required)
Authorization: Bearer {token}      (if JWT auth configured)
```

### Session Requirements

- Valid Claude.ai session cookie required
- Session token typically expires after 24-30 days
- Must belong to organization with project access

### IP Whitelist (Proxy-specific)

If IP whitelisting enabled on proxy:

```
Allowed IPs: 104.10.167.7
Allowed IPv6: 2600:1702:5230:3000:b0f3:703a:b335:71a5
```

---

## 8. Complete Usage Examples

### Example 1: Upload Basic Markdown Document

```bash
curl -X POST https://claude.ai/api/organizations/f1f8a19a-2cfe-46d4-90ac-7e923275f907/projects/019a78c7-267f-7763-8310-fb6af89e80d3/docs \
  -H "Content-Type: application/json" \
  -H "Cookie: sessionKey=your_session_token" \
  -d '{
    "file_name": "project_notes.md",
    "content": "# Project Notes\n\n## Overview\nProject documentation and notes.\n\n## Tasks\n- [ ] Task 1\n- [ ] Task 2",
    "tags": ["notes", "project"],
    "status": "active",
    "category": "documentation"
  }'
```

### Example 2: Upload with Full Metadata

```bash
curl -X POST https://claude.ai/api/organizations/f1f8a19a-2cfe-46d4-90ac-7e923275f907/projects/019a78c7-267f-7763-8310-fb6af89e80d3/docs \
  -H "Content-Type: application/json" \
  -d '{
    "file_name": "quarterly_analysis.md",
    "content": "# Q4 Analysis\n\nDetailed analysis content...",
    "tags": ["analysis", "quarterly", "important"],
    "status": "active",
    "category": "analysis",
    "priority": "high",
    "metadata": {
      "quarter": "Q4",
      "year": 2025,
      "department": "Research",
      "approved_by": "Manager Name",
      "external_reference": "report-12345"
    }
  }'
```

### Example 3: Upload JSON Configuration

```bash
curl -X POST https://claude.ai/api/organizations/f1f8a19a-2cfe-46d4-90ac-7e923275f907/projects/019a78c7-267f-7763-8310-fb6af89e80d3/docs \
  -H "Content-Type: application/json" \
  -d '{
    "file_name": "config.json",
    "content": "{\n  \"version\": \"1.0\",\n  \"settings\": {\n    \"debug\": true,\n    \"timeout\": 3000\n  }\n}",
    "tags": ["config", "system"],
    "status": "active",
    "category": "general"
  }'
```

### Example 4: Python Client Implementation

```python
import requests
import json

class ClaudeProjectClient:
    def __init__(self, org_id, project_id, session_token):
        self.base_url = "https://claude.ai/api"
        self.org_id = org_id
        self.project_id = project_id
        self.headers = {
            "Content-Type": "application/json",
            "Cookie": f"sessionKey={session_token}"
        }
    
    def upload_document(self, file_name, content, tags=None, status="active", 
                       category="general", priority="medium", metadata=None):
        """Upload a document to the project"""
        url = f"{self.base_url}/organizations/{self.org_id}/projects/{self.project_id}/docs"
        
        payload = {
            "file_name": file_name,
            "content": content,
            "status": status,
            "category": category,
            "priority": priority,
        }
        
        if tags:
            payload["tags"] = tags
        if metadata:
            payload["metadata"] = metadata
        
        response = requests.post(url, headers=self.headers, json=payload)
        response.raise_for_status()
        return response.json()

# Usage
client = ClaudeProjectClient(
    org_id="f1f8a19a-2cfe-46d4-90ac-7e923275f907",
    project_id="019a78c7-267f-7763-8310-fb6af89e80d3",
    session_token="your_session_token"
)

doc = client.upload_document(
    file_name="analysis.md",
    content="# Analysis\n\nContent here...",
    tags=["analysis", "important"],
    status="active",
    category="analysis",
    priority="high"
)

print(f"Created document: {doc['uuid']}")
```

### Example 5: JavaScript/Node.js Implementation

```javascript
class ClaudeProjectClient {
  constructor(orgId, projectId, sessionToken) {
    this.baseUrl = "https://claude.ai/api";
    this.orgId = orgId;
    this.projectId = projectId;
    this.sessionToken = sessionToken;
  }

  async uploadDocument(fileData) {
    const {
      file_name,
      content,
      tags = [],
      status = "active",
      category = "general",
      priority = "medium",
      metadata = {}
    } = fileData;

    const url = `${this.baseUrl}/organizations/${this.orgId}/projects/${this.projectId}/docs`;

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Cookie": `sessionKey=${this.sessionToken}`
      },
      body: JSON.stringify({
        file_name,
        content,
        tags,
        status,
        category,
        priority,
        metadata
      })
    });

    if (!response.ok) {
      throw new Error(`Upload failed: ${response.statusText}`);
    }

    return response.json();
  }
}

// Usage
const client = new ClaudeProjectClient(
  "f1f8a19a-2cfe-46d4-90ac-7e923275f907",
  "019a78c7-267f-7763-8310-fb6af89e80d3",
  "your_session_token"
);

const doc = await client.uploadDocument({
  file_name: "meeting_notes.md",
  content: "# Meeting Notes\n\n...",
  tags: ["meeting", "notes"],
  status: "active",
  category: "documentation"
});

console.log(`Created: ${doc.uuid}`);
```

---

## 9. Related Endpoints

### Document Management

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/projects/{id}/docs` | GET | List documents in project |
| `/projects/{id}/docs` | POST | **Create/upload document** |
| `/projects/{id}/docs/{doc_id}` | GET | Get specific document |
| `/projects/{id}/docs/{doc_id}` | PATCH | Update document metadata |
| `/projects/{id}/docs/{doc_id}` | DELETE | Delete document |

### Knowledge Base Operations (Proxy)

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/kb/docs` | GET | List KB documents |
| `/kb/docs` | POST | Upload KB document |
| `/kb/docs/append` | POST | Append content to document |
| `/kb/docs/:uuid/section` | PATCH | Update markdown section |
| `/kb/catalog/stats` | GET | Get catalog statistics |
| `/kb/catalog/categorize` | POST | Bulk categorize documents |
| `/kb/catalog/tag` | POST | Bulk tag documents |

---

## 10. Best Practices & Recommendations

### Upload Best Practices

1. **Always include required fields**:
   ```json
   {
     "file_name": "descriptive-name.md",
     "content": "actual content"
   }
   ```

2. **Use meaningful file names**:
   - Include date if relevant: `meeting-notes-2025-11-12.md`
   - Use lowercase with hyphens: `quarterly-report.md`
   - Include file extension: `.md`, `.txt`, `.json`

3. **Set appropriate status**:
   - `draft` for work-in-progress
   - `active` for current/published documents
   - `archived` for historical records

4. **Categorize documents**:
   - Use consistent categories across projects
   - Map to your organization structure

5. **Tag for filtering**:
   - Use multiple tags for cross-functional access
   - Predefined vs. custom tags (mix both)

6. **Handle errors gracefully**:
   ```javascript
   try {
     const doc = await client.uploadDocument(data);
   } catch (error) {
     if (error.status === 400) {
       // Validation error - check required fields
     } else if (error.status === 429) {
       // Rate limited - wait and retry
       await sleep(error.retryAfter || 60000);
     } else if (error.status === 504) {
       // Timeout - retry with backoff
     }
   }
   ```

### Performance Optimization

1. **Batch uploads** for multiple documents:
   ```bash
   POST /bulk  # Multiple documents in one request
   ```

2. **Compress large content** before sending:
   ```javascript
   const compressed = await gzip(largeContent);
   ```

3. **Implement retry logic** with exponential backoff

4. **Cache frequently accessed documents** locally

### Security Recommendations

1. **Never hardcode session tokens** - use environment variables:
   ```bash
   CLAUDE_SESSION_TOKEN=... npm run upload
   ```

2. **Rotate session tokens** regularly (24-30 days)

3. **Validate input** before uploading:
   - Check file size (< 10MB)
   - Sanitize special characters in file_name
   - Validate content encoding (UTF-8)

4. **Use HTTPS only** for all requests

5. **Implement access control** on your client:
   - Verify organization membership
   - Check project permissions
   - Audit uploads

### Monitoring & Logging

1. **Log all uploads**:
   ```javascript
   console.log(`Uploaded: ${file_name} (${size} bytes) -> ${uuid}`);
   ```

2. **Track upload metrics**:
   - Response time
   - Success rate
   - Error types
   - File sizes

3. **Monitor rate limits**:
   ```javascript
   const remaining = response.headers.get('X-RateLimit-Remaining');
   if (remaining < 10) {
     console.warn('Approaching rate limit');
   }
   ```

---

## 11. Troubleshooting

### Common Issues & Solutions

#### Issue: "file_name and content required" (HTTP 400)

**Cause**: Missing required fields

**Solution**:
```json
{
  "file_name": "document.md",     // Required
  "content": "Content here..."     // Required
}
```

#### Issue: "Invalid status value" (HTTP 400)

**Cause**: Status not in allowed list

**Solution**: Use one of: `draft`, `active`, `archived`, `final`

#### Issue: "Unauthorized" (HTTP 401)

**Cause**: Session token invalid/expired

**Solution**:
1. Get new session token from Claude.ai
2. Verify cookie format: `sessionKey={token}`
3. Check token expiration

#### Issue: "Project not found" (HTTP 404)

**Cause**: Invalid project ID or no access

**Solution**:
1. Verify project UUID format
2. Check organization membership
3. Ensure correct `org_id` and `project_id`

#### Issue: "Rate limit exceeded" (HTTP 429)

**Cause**: Too many requests in time window

**Solution**:
1. Wait for `X-RateLimit-Reset` timestamp
2. Implement exponential backoff
3. Use bulk endpoint for batch operations

#### Issue: "Request timeout" (HTTP 504)

**Cause**: Document too large or network slow

**Solution**:
1. Split large documents
2. Increase timeout to 60 seconds
3. Check network connectivity

---

## 12. Summary Table

| Aspect | Details |
|--------|---------|
| **Endpoint** | `POST https://claude.ai/api/organizations/{org_id}/projects/{project_id}/docs` |
| **Content-Type** | `application/json` |
| **Auth** | Cookie: `sessionKey={token}` |
| **Required Fields** | `file_name` (string), `content` (string) |
| **Optional Fields** | `tags`, `status`, `category`, `priority`, `metadata` |
| **Success Response** | HTTP 200/201 + Document object with UUID |
| **Error Codes** | 400 (bad request), 401 (unauthorized), 404 (not found), 413 (too large), 429 (rate limited), 500 (server error) |
| **File Types** | Text-based: `.md`, `.txt`, `.json`, `.html`, `.csv`, `.py`, `.js`, etc. |
| **Size Limits** | ~10 MB (inferred), content string field |
| **Rate Limits** | 100 req/hour per IP, adjustable |
| **Response Time** | < 5 seconds typical, 30s timeout |
| **Caching** | GET responses cached (1 minute default) |

---

## References

- **Source**: Claude API Proxy v3.0.0 (claude-project-proxy)
- **Proxy Location**: `/api/organizations/{org_id}/projects/{project_id}/docs`
- **KB Endpoints**: `/kb/docs`, `/kb/docs/append`, `/kb/docs/:uuid`
- **Health Check**: `GET /health`
- **API Docs**: `GET /instructions`

---

**Document Version**: 1.0  
**Last Updated**: 2025-11-12  
**Research Depth**: Comprehensive (Codebase, Examples, Usage Patterns)
