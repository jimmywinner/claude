# Claude.ai File Upload - Quick Reference

## TL;DR

**Upload a document to Claude project:**

```bash
curl -X POST https://claude.ai/api/organizations/{org_id}/projects/{project_id}/docs \
  -H "Content-Type: application/json" \
  -H "Cookie: sessionKey={token}" \
  -d '{
    "file_name": "document.md",
    "content": "# Content here\n\nActual document content...",
    "tags": ["tag1"],
    "status": "active",
    "category": "general"
  }'
```

---

## Minimum Required

```json
{
  "file_name": "document.md",
  "content": "Document content..."
}
```

---

## Full Parameters

```json
{
  "file_name": "document.md",
  "content": "# Content\n\nContent here...",
  "tags": ["tag1", "tag2"],
  "status": "active",
  "category": "general",
  "priority": "medium",
  "metadata": {
    "custom_key": "custom_value",
    "version": "1.0"
  }
}
```

---

## Parameter Values

### status (Optional)
- `draft` - Work in progress
- `active` - Current/Published (default)
- `archived` - Historical
- `final` - Locked/Immutable

### category (Optional)
- `general` (default)
- `kb_automation`
- `foreclosure`
- `legal`
- `research`
- `analysis`
- `documentation`

### priority (Optional)
- `low`
- `medium` (default)
- `high`

---

## Response

**HTTP 200/201:**
```json
{
  "uuid": "550e8400-e29b-41d4-a716-446655440000",
  "file_name": "document.md",
  "content": "...",
  "size": 1024,
  "tags": ["tag1"],
  "status": "active",
  "category": "general",
  "priority": "medium",
  "created_at": "2025-11-12T10:30:45.123Z",
  "updated_at": "2025-11-12T10:30:45.123Z"
}
```

---

## Error Codes

| Code | Meaning |
|------|---------|
| 400 | Missing `file_name` or `content` |
| 401 | Invalid/expired session token |
| 404 | Project not found |
| 413 | File too large (>10MB) |
| 429 | Rate limited (100 req/hour) |
| 500 | Server error |

---

## Common Patterns

### Python
```python
import requests

headers = {
    "Content-Type": "application/json",
    "Cookie": f"sessionKey={token}"
}

response = requests.post(
    f"https://claude.ai/api/organizations/{org_id}/projects/{project_id}/docs",
    headers=headers,
    json={
        "file_name": "doc.md",
        "content": "Content...",
        "status": "active"
    }
)

doc = response.json()
print(f"Created: {doc['uuid']}")
```

### JavaScript
```javascript
const response = await fetch(
  `https://claude.ai/api/organizations/${orgId}/projects/${projectId}/docs`,
  {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Cookie": `sessionKey=${token}`
    },
    body: JSON.stringify({
      file_name: "doc.md",
      content: "Content...",
      status: "active"
    })
  }
);

const doc = await response.json();
console.log(`Created: ${doc.uuid}`);
```

---

## Proxy Endpoints

Through Cloudflare Worker at `/api/organizations/{org_id}/projects/{project_id}/docs`

### Document CRUD
- `GET /docs` - List documents
- `POST /docs` - **Upload document** ⭐
- `GET /docs/{id}` - Get specific document
- `PATCH /docs/{id}` - Update metadata
- `DELETE /docs/{id}` - Delete document

### Knowledge Base (Alternative)
- `POST /kb/docs` - Upload KB document
- `POST /kb/docs/append` - Append content
- `POST /kb/catalog/categorize` - Bulk categorize
- `POST /kb/catalog/tag` - Bulk tag

---

## Tips

1. **Escape newlines**: Use `\n` for new lines in JSON
2. **UUID returned**: Use response `uuid` for future references
3. **Batch uploads**: Use `POST /bulk` for multiple documents
4. **Rate limits**: 100 requests/hour per IP
5. **Session valid**: ~24-30 days before expiration

---

**Full Documentation**: See `CLAUDE_FILE_UPLOAD_ENDPOINT.md`
