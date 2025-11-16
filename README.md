# Claude API Proxy + KB Automation v3.0.0

A production-ready Cloudflare Worker providing unified access to Claude API and a complete Knowledge Base (KB) automation system with document management, APPEND operations, and organization features.

**Status**: ✅ Production Ready | **Last Updated**: 2025-11-12

---

## 🎯 Overview

This is a unified system combining two capabilities:

### 1. **Claude API Proxy** (18 endpoints)
- Proxy requests to Claude.ai API
- Manage projects, conversations, documents
- Network orchestration and bulk operations
- Rate limiting and caching

### 2. **KB Automation System** (13 endpoints) ⭐ NEW
- Complete document management (CRUD)
- **APPEND operations** - append content without creating new files
- Catalog and organization with metadata
- Version control and snapshots
- Batch operations for bulk actions

---

## 🚀 Features

### Core Features
- ✅ **Secure IP Whitelisting** (IPv4 + IPv6)
- ✅ **API Key Authentication** (optional)
- ✅ **CORS Support** for web applications
- ✅ **Comprehensive Logging** (JSON format)
- ✅ **Error Handling** with specific status codes
- ✅ **Performance Monitoring** with ProxyLogger

### KB Automation Features
- ✅ **Document Upload** with metadata (tags, category, status)
- ✅ **APPEND Pattern** - prevent KB bloat with session-based appending
- ✅ **Metadata Management** - update document properties
- ✅ **Catalog Statistics** - track document counts, sizes, categories, tags
- ✅ **Bulk Operations** - categorize, tag, and append to multiple documents
- ✅ **Version Control** - create snapshots and list document history
- ✅ **Search & Filter** - find documents by name, category, tags

---

## 📋 Quick Start

### 1. Access the Worker

```bash
# Main worker URL
https://claude-project-proxy.authorityandbrand.workers.dev

# Check if it's healthy
curl https://claude-project-proxy.authorityandbrand.workers.dev/health
```

### 2. View Available Endpoints

```bash
# Get all endpoints
curl https://claude-project-proxy.authorityandbrand.workers.dev/endpoints | jq .

# Get complete API documentation
curl https://claude-project-proxy.authorityandbrand.workers.dev/instructions | jq .
```

### 3. Use KB Automation (Python Example)

```python
import requests
import json

BASE_URL = "https://claude-project-proxy.authorityandbrand.workers.dev"
ORG_ID = "f1f8a19a-2cfe-46d4-90ac-7e923275f907"
PROJECT_ID = "019a78c7-267f-7763-8310-fb6af89e80d3"

# Upload a document
doc = requests.post(
    f"{BASE_URL}/kb/docs",
    json={
        "file_name": "meeting_notes.md",
        "content": "# Meeting Notes\n\nInitial content...",
        "tags": ["meeting", "notes"],
        "status": "active"
    }
).json()

print(f"Created document: {doc['uuid']}")

# Append to document
requests.post(
    f"{BASE_URL}/kb/docs/append",
    json={
        "uuid": doc['uuid'],
        "content": "\n## Follow-up Items\n- Item 1\n- Item 2"
    }
)

print("✓ Content appended without creating new file!")
```

### 4. Use KB Automation (curl Examples)

```bash
# Upload document
curl -X POST https://claude-project-proxy.authorityandbrand.workers.dev/kb/docs \
  -H "Content-Type: application/json" \
  -d '{
    "file_name": "example.md",
    "content": "# Example\n\nContent...",
    "tags": ["example"],
    "status": "active",
    "category": "general"
  }'

# List documents
curl https://claude-project-proxy.authorityandbrand.workers.dev/kb/docs

# Get catalog stats
curl https://claude-project-proxy.authorityandbrand.workers.dev/kb/catalog/stats
```

---

## 🔐 Security

### IP Whitelisting
- **Enabled**: Yes
- **IPv4**: 104.10.167.7
- **IPv6**: 2600:1702:5230:3000:b0f3:703a:b335:71a5
- Access denied for other IPs (403 Forbidden)

### Configuration
Edit `wrangler.jsonc` to adjust:
```jsonc
"vars": {
  "ENABLE_IP_WHITELIST": "true",
  "ALLOWED_IPS": "104.10.167.7,2600:1702:5230:3000:b0f3:703a:b335:71a5"
}
```

### Optional: API Key
```bash
# Set API key in environment
npx wrangler secret put PROXY_API_KEY

# Then require it in requests
curl -H "X-API-Key: your-key" https://claude-project-proxy.authorityandbrand.workers.dev/api/...
```

---

## 📡 Endpoint Categories

### System Endpoints (5)
| Path | Method | Description |
|------|--------|-------------|
| `/health` | GET | Health check with feature status |
| `/analytics` | GET | Usage analytics and metrics |
| `/endpoints` | GET | Endpoint discovery |
| `/instructions` | GET | **Complete API reference** |
| `/bulk` | POST | Bulk operations processor |

### KB Automation Endpoints (13) ⭐
| Path | Method | Description |
|------|--------|-------------|
| `/kb/docs` | GET/POST | List/upload documents |
| `/kb/docs/:uuid` | GET/PATCH/DELETE | Manage specific document |
| `/kb/docs/find` | GET | Find document by name |
| `/kb/docs/append` | POST | **Append content to document** |
| `/kb/docs/append-section` | POST | Append markdown section |
| `/kb/docs/:uuid/section` | PATCH | Update specific section |
| `/kb/catalog` | GET | Get complete catalog |
| `/kb/catalog/stats` | GET | Catalog statistics |
| `/kb/catalog/categorize` | POST | Bulk categorize |
| `/kb/catalog/tag` | POST | Bulk tag documents |
| `/kb/version` | POST | Create version snapshot |
| `/kb/version/:uuid` | GET | List document versions |
| `/kb/batch-append` | POST | Batch append operations |

### Claude Proxy Endpoints (19) ⭐
- `/api/organizations` - List organizations
- `/api/projects` - List projects
- `/api/conversations/:projectId` - Get conversations
- `/api/conversations/:conversationId/wiggle/download-file` - **NEW: Download conversation files**
- `/api/documents/:projectId` - Get documents
- And 14+ more proxy routes

### Network Endpoints (6)
- `/network/dns` - DNS lookup
- `/network/ping` - Ping host
- `/network/trace-route` - Trace route
- And more network utilities

---

## 🛠 Deployment

### Local Development
```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Worker accessible at http://localhost:8787
```

### Production Deployment
```bash
# Deploy to Cloudflare
npm run deploy

# Or use provided script
./deploy.sh

# View logs in real-time
npx wrangler tail
```

### Configuration Files
- **wrangler.jsonc** - Main configuration
- **src/index.ts** - Worker source code (2020 lines)
- **package.json** - Dependencies and scripts
- **tsconfig.json** - TypeScript configuration

---

## 📊 Project Structure

```
claude-project-proxy/
├── src/
│   └── index.ts              (2020 lines - all functionality)
├── CHANGELOG.md              (✨ Complete version history)
├── README.md                 (This file - current docs)
├── CLAUDE.md                 (Development guidelines)
├── wrangler.jsonc            (Worker configuration)
├── package.json              (Dependencies)
├── deploy.sh                 (Deployment script)
├── archive/                  (Historical documentation)
│   ├── COMPREHENSIVE-REPORT.md
│   ├── RESEARCH_DATABASE_DESIGN.md
│   ├── TEST-REPORT.md
│   ├── test-suite.js
│   └── USAGE-EXAMPLES.md
└── ...other config files
```

---

## 🎓 Usage Examples

### KB Automation Workflow

**Scenario**: Tracking a multi-session research project without KB bloat

```python
# Session 1: Initial analysis
doc = requests.post(f"{BASE_URL}/kb/docs", json={
    "file_name": "research_project.md",
    "content": "# Research Project\n\n## Session 1\nInitial findings...",
    "tags": ["research", "session_1"]
}).json()

uuid = doc['uuid']

# Session 2: Append new findings
requests.post(f"{BASE_URL}/kb/docs/append", json={
    "uuid": uuid,
    "content": "\n## Session 2\nAdditional analysis..."
})

# Session 3: Append more findings
requests.post(f"{BASE_URL}/kb/docs/append", json={
    "uuid": uuid,
    "content": "\n## Session 3\nFinal conclusions..."
})

# Result: ONE document with all sessions (no bloat!)
```

### Catalog Organization

```python
# Get statistics
stats = requests.get(f"{BASE_URL}/kb/catalog/stats").json()
print(f"Total documents: {stats['total_documents']}")
print(f"Categories: {stats['by_category']}")
print(f"Tags: {stats['by_tag']}")

# Bulk categorize documents
requests.post(f"{BASE_URL}/kb/catalog/categorize", json={
    "doc_uuids": [uuid1, uuid2, uuid3],
    "category": "foreclosure_analysis"
})

# Bulk tag documents
requests.post(f"{BASE_URL}/kb/catalog/tag", json={
    "doc_uuids": [uuid1, uuid2, uuid3],
    "tags": ["batch_import", "important"]
})
```

### Download Files from Conversations ⭐ NEW

**Scenario**: Download files that Claude creates during conversations

```python
import requests

# Download a file created during a conversation
org_id = "f1f8a19a-2cfe-46d4-90ac-7e923275f907"
conversation_id = "fe8a6ac6-39c7-4245-8125-06439feda16c"
file_path = "/mnt/user-data/outputs/DETAILED_DEFECT_ANALYSIS.md"

url = f"https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/{org_id}/conversations/{conversation_id}/wiggle/download-file"

response = requests.get(url, params={"path": file_path})

# Save the file
if response.status_code == 200:
    filename = file_path.split('/')[-1]
    with open(filename, 'wb') as f:
        f.write(response.content)
    print(f"✓ Downloaded: {filename} ({len(response.content)} bytes)")
else:
    print(f"❌ Error: {response.status_code}")
```

**Using curl:**
```bash
curl "https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/f1f8a19a-2cfe-46d4-90ac-7e923275f907/conversations/fe8a6ac6-39c7-4245-8125-06439feda16c/wiggle/download-file?path=%2Fmnt%2Fuser-data%2Foutputs%2FDETAILED_DEFECT_ANALYSIS.md" \
  -H "Accept: application/octet-stream" \
  -o DETAILED_DEFECT_ANALYSIS.md

# File is now downloaded to current directory
ls -lh DETAILED_DEFECT_ANALYSIS.md
```

**Important Notes:**
- Files created by Claude are stored at `/mnt/user-data/outputs/{filename}`
- Include the full path in the `path` query parameter (URL encoded)
- The worker proxies the request through IP-whitelisted authentication
- Response includes helpful headers:
  - `X-Request-ID`: Unique request identifier
  - `X-File-Size`: File size in bytes
  - `X-Proxy-Time`: Proxy processing time in ms

### Upload Documents to Projects ⭐ ENHANCED

**Scenario**: Directly upload documents to a Claude project with full parameter support (tags, status, category, priority, metadata)

#### Basic Upload (Python)
```python
import requests

org_id = "f1f8a19a-2cfe-46d4-90ac-7e923275f907"
project_id = "019a7525-9042-7351-8405-13b145a0e0a6"

# Basic upload - minimal parameters
response = requests.post(
    f"https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/{org_id}/projects/{project_id}/docs",
    json={
        "file_name": "analysis.md",
        "content": "# Analysis\n\nContent here..."
    }
)

doc = response.json()
print(f"✓ Document created: {doc['uuid']}")
```

#### Full-Featured Upload (Python)
```python
import requests

org_id = "f1f8a19a-2cfe-46d4-90ac-7e923275f907"
project_id = "019a7525-9042-7351-8405-13b145a0e0a6"

# Upload with all parameters
response = requests.post(
    f"https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/{org_id}/projects/{project_id}/docs",
    json={
        "file_name": "defect_analysis.md",
        "content": "# Defect Analysis\n\n## Executive Summary\n\n...",
        "tags": ["analysis", "defects", "high-priority"],
        "status": "active",
        "category": "foreclosure",
        "priority": "high",
        "metadata": {
            "analyst": "John Smith",
            "date": "2025-11-12",
            "project_code": "ACME-001"
        }
    }
)

if response.status_code == 200:
    doc = response.json()
    print(f"✓ Document created: {doc['uuid']}")
    print(f"  File: {doc['file_name']}")
    print(f"  Size: {doc['size']} bytes")
    print(f"  Status: {doc['status']}")
else:
    print(f"✗ Error: {response.status_code}")
    print(response.json())
```

#### Using curl
```bash
# Basic upload
curl -X POST https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/f1f8a19a-2cfe-46d4-90ac-7e923275f907/projects/019a7525-9042-7351-8405-13b145a0e0a6/docs \
  -H "Content-Type: application/json" \
  -d '{
    "file_name": "analysis.md",
    "content": "# Analysis\n\nContent..."
  }'

# Full-featured upload
curl -X POST https://claude-project-proxy.authorityandbrand.workers.dev/api/organizations/f1f8a19a-2cfe-46d4-90ac-7e923275f907/projects/019a7525-9042-7351-8405-13b145a0e0a6/docs \
  -H "Content-Type: application/json" \
  -d '{
    "file_name": "defect_analysis.md",
    "content": "# Defect Analysis\n\n## Executive Summary\n...",
    "tags": ["analysis", "defects", "urgent"],
    "status": "active",
    "category": "foreclosure",
    "priority": "high",
    "metadata": {
      "analyst": "John Smith",
      "date": "2025-11-12",
      "project": "ACME-001"
    }
  }'
```

**Supported Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `file_name` | string | ✓ | Document file name (e.g., "analysis.md") |
| `content` | string | ✓ | Document content (Markdown, JSON, HTML, XML, CSV, text, code) |
| `tags` | array | | Tags for categorization (e.g., ["analysis", "urgent"]) |
| `status` | enum | | Document status: `draft`, `active`, `archived`, `final` |
| `category` | enum | | Document category: `general`, `kb_automation`, `foreclosure`, `legal`, `research`, `analysis`, `documentation` |
| `priority` | enum | | Priority level: `low`, `medium`, `high` |
| `metadata` | object | | Custom metadata (any key-value pairs) |

**Constraints:**
- Maximum file size: ~10 MB
- Request timeout: 30 seconds
- Content types: Markdown, JSON, HTML, XML, CSV, plain text, code files, PDF/DOCX (base64)

**Response Example:**
```json
{
  "uuid": "550e8400-e29b-41d4-a716-446655440000",
  "file_name": "analysis.md",
  "size": 1024,
  "created_at": "2025-11-12T10:30:00Z",
  "status": "active",
  "tags": ["analysis"],
  "category": "research",
  "priority": "high",
  "_meta": {
    "requestId": "req-123-abc",
    "uploadedAt": "2025-11-12T10:30:00Z",
    "processingTime": 245
  }
}
```

---

## 🔍 Monitoring & Debugging

### Check Worker Health
```bash
curl https://claude-project-proxy.authorityandbrand.workers.dev/health | jq .
```

**Response:**
```json
{
  "status": "healthy",
  "service": "claude-api-proxy-kb-automation",
  "version": "3.0.0",
  "features": {
    "kbAutomation": true,
    "fullCRUD": true,
    "appendOperations": true,
    "versionControl": true
  }
}
```

### View Live Logs
```bash
npx wrangler tail --format pretty
```

### Test Access
```bash
# If IP whitelist rejects your IP, you'll see:
curl https://claude-project-proxy.authorityandbrand.workers.dev/health

# Response:
{
  "error": "Access denied",
  "message": "Your IP address is not authorized to access this service",
  "yourIp": "YOUR.IP.ADDRESS",
  "debug": "Update wrangler.jsonc ALLOWED_IPS to include your IP"
}
```

---

## 🧪 Testing

### Health Check
```bash
curl https://claude-project-proxy.authorityandbrand.workers.dev/health
```

### List Endpoints
```bash
curl https://claude-project-proxy.authorityandbrand.workers.dev/endpoints | jq .endpoints
```

### API Documentation
```bash
curl https://claude-project-proxy.authorityandbrand.workers.dev/instructions | jq .
```

---

## 📚 Documentation

- **CHANGELOG.md** - Complete version history and what changed in each version
- **CLAUDE.md** - Development guidelines, architecture, and common tasks
- **archive/** - Historical documentation (reference only)
- **`/instructions` endpoint** - Live API reference with all parameters
- **`/endpoints` endpoint** - Real-time endpoint discovery

---

## 🐛 Troubleshooting

### "Access denied" - 403 Forbidden
- Check if your IP is in `ALLOWED_IPS` (wrangler.jsonc)
- IPv6 users: Use IPv6 address format `xxxx:xxxx:xxxx:...`
- Test with: `curl https://worker-url/health`

### "Document not found" - 404
```bash
# List all documents to verify it exists
curl https://claude-project-proxy.authorityandbrand.workers.dev/kb/docs

# Use find by name instead of UUID
curl "https://claude-project-proxy.authorityandbrand.workers.dev/kb/docs/find?name=filename.md"
```

### "Connection timeout" - 504
- Worker may be processing large files
- Default timeout: 30 seconds
- Check logs: `npx wrangler tail`

### "KV Namespace not configured"
- Catalog operations require KV binding
- Update `wrangler.jsonc` to add KV namespace
- Redeploy worker: `npm run deploy`

---

## 📞 Support & Resources

- **API Reference**: `GET /instructions`
- **Endpoint Discovery**: `GET /endpoints`
- **Health Status**: `GET /health`
- **Logs**: `npx wrangler tail`
- **Dashboard**: https://dash.cloudflare.com/workers

---

## 📝 Version History

| Version | Date | Features |
|---------|------|----------|
| **3.0.0** | 2025-11-12 | KB Automation + IPv6 Support ⭐ |
| 2.0.0 | 2025-10-24 | Complete API Proxy |
| 1.0.0 | 2025-10-13 | Initial Release |

See **CHANGELOG.md** for detailed version history.

---

## ⚡ Quick Commands

```bash
# Development
npm run dev                    # Local testing
npm test                       # Run tests

# Deployment
npm run deploy                 # Deploy to production
npx wrangler secret put NAME   # Set secrets
npx wrangler tail             # View logs

# Configuration
npm run cf-typegen            # Generate types
```

---

**Status**: ✅ Production Ready
**Deployed Version**: 3.0.0
**Last Updated**: 2025-11-12
**Maintained by**: Claude Code
