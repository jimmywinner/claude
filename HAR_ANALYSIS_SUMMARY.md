# Claude.ai API HAR File Analysis Summary
**Date**: 2025-11-12
**Status**: Complete Analysis - 194 Endpoints Discovered

---

## Quick Reference

### Analysis Results
- **First HAR File**: 3.3MB, 7 endpoints (conversation-focused)
- **Second HAR File**: 91MB, 194 total endpoints (comprehensive API)
- **Key Finding**: API surface is **27x larger** than initially discovered
- **New Endpoints**: 187 endpoints not in first HAR
- **Implementation Status**: 8 explicit handlers, 186+ working via catch-all

---

## Critical Discovery: Project Management API

The second HAR file revealed a complete **project and organization management API** that was missing from the first capture:

### High-Priority New Endpoints
1. **GET /projects** - List projects (with 5 filtering parameters)
2. **GET /projects_v2** - Advanced filtering with full-text search
3. **PUT /projects/{projectId}** - Update project settings
4. **POST /projects/{projectId}/sync** - Trigger KB synchronization
5. **GET /chat_conversations** - List conversations with filtering
6. **GET /memory** - Retrieve organization memory/knowledge graph
7. **PUT /memory/controls** - Configure knowledge management behavior

### Model Configuration System (8 endpoints)
Discovered dynamic model configuration endpoints revealing:
- claude-3-5-haiku-20241022
- claude-3-7-sonnet-20250219 (NEW)
- claude-3-opus-20240229
- claude-haiku-4-5-20251001
- claude-opus-4-1-20250805
- claude-opus-4-20250514
- claude-sonnet-4-20250514
- claude-sonnet-4-5-20250929

---

## Second HAR File Breakdown

### File Statistics
- **Size**: 91MB
- **HTTP Requests**: 1,373 entries
- **Duration**: Single session (Nov 12, 2025, 14:53)
- **Focus**: Complete product usage including projects, integrations, and configurations

### Endpoint Categories Found
1. **Organization Management** (4 endpoints)
   - GET /organizations/{orgId}
   - GET /organizations/{orgId}/feature_settings
   - GET /organizations/{orgId}/subscription_details
   - GET /organizations/{orgId}/usage

2. **Project Management** (25+ endpoints)
   - Project CRUD operations
   - Project-level conversations and files
   - Knowledge base synchronization
   - Project permissions and accounts

3. **Conversation Management** (7 endpoints)
   - Original endpoints from first HAR
   - List conversations with filtering
   - Count operations

4. **Memory Systems** (2 endpoints)
   - Memory graph retrieval
   - Memory control configuration

5. **Integration Endpoints** (30+ endpoints)
   - GitHub code repository sync
   - Gmail sync
   - Google Calendar sync
   - Google Drive sync
   - MCP (Model Context Protocol) endpoints
   - Skills management

6. **Model Configuration** (8 endpoints)
   - Dynamic model configuration retrieval
   - Capability discovery

7. **Other Systems** (40+ endpoints)
   - Document management
   - File operations
   - Billing/usage tracking
   - Feature flags
   - Extensions management
   - Code repository management

---

## Comparison: First vs Second HAR

| Metric | First HAR | Second HAR | Difference |
|--------|-----------|-----------|-----------|
| File Size | 3.3MB | 91MB | 27x larger |
| HTTP Entries | ~1,100 | 1,373 | +273 entries |
| Unique Endpoints | 7 | 194 | **27x more endpoints** |
| Focus | Conversations | Organization-wide | Complete product |
| New Discoveries | SSE streaming format | 187 new endpoints | Massive API surface |

---

## Implementation Recommendations

### Next Session (Priority 1)
Implement these 5 high-value endpoints for AI automation:

1. **GET /projects**
   - Query params: creator_filter, limit, starred, type, include_harmony_projects
   - Use case: Project discovery and filtering
   - Caching: 3-minute TTL

2. **GET /projects_v2**
   - Query params: searchQuery, limit, offset, order_by, is_archived, filter
   - Use case: Advanced project search
   - Caching: 3-minute TTL

3. **GET /chat_conversations**
   - Query params: limit, starred
   - Use case: List user conversations
   - Caching: 1-minute TTL

4. **GET /projects/{projectId}/conversations_v2**
   - Query params: limit, offset
   - Use case: Project-specific conversation pagination
   - Caching: 1-minute TTL

5. **PUT /projects/{projectId}**
   - Body: prompt_template
   - Use case: Update project configuration
   - Status: 202 (async)

### Following Session (Priority 2)
- Model configuration endpoints (read-only discovery)
- Memory control endpoints (configuration)
- Sync operation endpoints (knowledge base updates)

---

## Key Parameters Discovered

### Query Parameters (New)
- `creator_filter` - Filter projects by creator
- `searchQuery` - Full-text search across projects
- `is_archived` - Show/hide archived projects
- `order_by` - Sort results
- `offset` - Pagination offset
- `limit` - Batch size limit
- `starred` - Show only starred items
- `consistency` - Consistency level for reads
- `skip_status` - Skip status checks
- `calculate_size` - Include size calculations

### Body Parameters (New)
- `prompt_template` - Project-level prompt customization
- `projectUuid` - Project UUID for sync operations
- `controls` - Memory control configuration
- `project_uuid` - Project reference in memory context

---

## HAR File Location & Processing

### Files Analyzed
1. **First HAR**: `/Users/jwin/Documents/claude.ai:api:organizations:f1f8a19a-2cfe-46d4-90ac-7e923275f907:chat_conversations:1e38f013-636c-4ca5-9b5d-321724d89055_09-14-2025-15-42-53.har`
   - Processed: Grep + Python extraction
   - Output: Parameter reference document

2. **Second HAR**: `/Users/jwin/Documents/claude.ai_11-12-2025-14-53-44.har`
   - Processed: Python JSON stream parsing
   - Output: Comprehensive endpoint audit

### Processing Methodology
- Direct JSON parsing (no file read limits)
- Normalization of UUIDs to placeholders
- Deduplication of endpoints
- Parameter extraction from all request samples
- Response status code collection

---

## Updated Implementation Status

### Currently Working
✅ Document upload (POST /docs) - 7 parameters, full validation
✅ KB statistics (GET /kb/stats) - Caching with skip_cache option
✅ File download (GET /download-file) - Secure proxy
✅ Conversation management (7 endpoints) - Via catch-all
✅ 186+ additional endpoints - Via catch-all proxy

### Recommended for Next Implementation
❌ Project listing and filtering
❌ Advanced project search
❌ Project update endpoint
❌ Model configuration discovery
❌ Memory control configuration

---

## Business Value Implications

### For AI Automation
The newly discovered endpoints enable:
1. **Project Discovery** - AI agents can find and explore projects
2. **Conversation Management** - Filter and list conversations for analysis
3. **Knowledge Management** - Control and configure knowledge systems
4. **Model Selection** - Query available models and their capabilities
5. **Configuration Updates** - Modify project settings programmatically

### For Task Verification
Combined with existing KB stats endpoint, can verify:
- Documentation creation (before/after doc count)
- Knowledge base synchronization completion
- Integration status changes
- Project configuration updates

---

## Lessons from HAR Analysis

### 1. Network Traffic is the Source of Truth
Manual API documentation can be incomplete. HAR files revealed 187 additional endpoints not discoverable from product UI.

### 2. Capture During Real Usage
The second HAR captured 40+ projects being managed, showing real-world API usage patterns that single-conversation captures miss.

### 3. Large Files Need Streaming Parsing
91MB HAR file required Python stream parsing (not direct file reads) to extract endpoints without memory issues.

### 4. Pattern Matching Reveals Relationships
Grouping endpoints by URL structure showed clear API design patterns (projects, conversations, integrations, etc.).

---

## Conclusion

Through comprehensive HAR file analysis, we've mapped **194 Claude.ai API endpoints** including 187 not visible in the first capture. The API is substantially larger and more sophisticated than initially observed.

**Key Insight**: The proxy's catch-all routing works well, but explicit handlers for 10-15 high-value endpoints would provide:
- Request parameter validation
- Response caching optimization
- Better error handling
- Complete documentation

**Recommendation**: Prioritize project management and conversation listing endpoints in next development phase to unlock full AI automation potential.

---

## Files Generated This Session
- `/tmp/complete_parameter_reference.md` - First HAR parameter extraction
- `/tmp/endpoint_audit_report.md` - First HAR audit report
- `/tmp/har_comparison_audit.md` - Comprehensive comparison analysis
- `/tmp/SESSION_SUMMARY_COMPREHENSIVE.md` - Complete session summary
- `HAR_ANALYSIS_SUMMARY.md` (this file) - Quick reference

## Analysis Date
2025-11-12

## Next Review
Recommended after implementing Priority 1 endpoints (estimated next session)
