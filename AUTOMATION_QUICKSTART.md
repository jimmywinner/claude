# Automation Endpoints Quick Start

## TL;DR

Remote trigger Python automation scripts (real_project_analyzer.py, real_optimizer.py) via REST API.

**Worker URL:** https://claude-project-proxy.authorityandbrand.workers.dev

## Quick Commands

### 1. Trigger Analysis
```bash
curl -X POST "https://claude-project-proxy.authorityandbrand.workers.dev/automation/run-analysis" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"full_scan": true, "max_projects": 100, "timeout_seconds": 300}'
```

### 2. Check Job Status
```bash
curl -X GET "https://claude-project-proxy.authorityandbrand.workers.dev/automation/status/JOB_ID" \
  -H "Authorization: Bearer $TOKEN"
```

### 3. Trigger Optimization (Dry Run)
```bash
curl -X POST "https://claude-project-proxy.authorityandbrand.workers.dev/automation/run-optimization" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"dry_run": true, "target_projects": [], "optimization_type": "all"}'
```

### 4. Trigger Optimization (LIVE - Real Changes)
```bash
curl -X POST "https://claude-project-proxy.authorityandbrand.workers.dev/automation/run-optimization?live=true" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"target_projects": ["uuid1"], "optimization_type": "all"}'
```

### 5. Schedule Daily Analysis
```bash
curl -X POST "https://claude-project-proxy.authorityandbrand.workers.dev/automation/schedule" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"action": "analyze", "schedule": "daily", "time": "02:00:00", "enabled": true}'
```

### 6. View History
```bash
curl -X GET "https://claude-project-proxy.authorityandbrand.workers.dev/automation/history?limit=20" \
  -H "Authorization: Bearer $TOKEN"
```

### 7. List Schedules
```bash
curl -X GET "https://claude-project-proxy.authorityandbrand.workers.dev/automation/schedules" \
  -H "Authorization: Bearer $TOKEN"
```

### 8. Process Pending Jobs
```bash
curl -X POST "https://claude-project-proxy.authorityandbrand.workers.dev/automation/process-pending" \
  -H "Authorization: Bearer $TOKEN"
```

## Test All Endpoints

```bash
cd /Users/jwin/cloudflare-setup/cloudflare-workers/workers/claude-project-proxy
./test-automation-endpoints.sh <SESSION_TOKEN>
```

## Python Integration

```python
import requests

WORKER_URL = "https://claude-project-proxy.authorityandbrand.workers.dev"
TOKEN = "your_session_token"

# 1. Trigger job
response = requests.post(
    f"{WORKER_URL}/automation/run-analysis",
    headers={"Authorization": f"Bearer {TOKEN}"},
    json={"full_scan": True, "max_projects": 100}
)
job_id = response.json()["job_id"]

# 2. Update progress
requests.post(
    f"{WORKER_URL}/automation/webhook/{job_id}",
    json={
        "status": "running",
        "progress": {"current": 50, "total": 100, "percent": 50}
    }
)

# 3. Send results
requests.post(
    f"{WORKER_URL}/automation/webhook/{job_id}",
    json={
        "status": "completed",
        "results": {"projects_analyzed": 100, "issues_found": 5},
        "progress": {"current": 100, "total": 100, "percent": 100}
    }
)
```

## Endpoints Summary

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/automation/run-analysis` | POST | Trigger analysis job |
| `/automation/run-optimization` | POST | Trigger optimization job |
| `/automation/status/:job_id` | GET | Check job status |
| `/automation/schedule` | POST | Create schedule |
| `/automation/history` | GET | View job history |
| `/automation/schedules` | GET | List schedules |
| `/automation/process-pending` | POST | Process pending jobs |
| `/automation/webhook/:job_id` | POST | Update job status |

## Authentication

All endpoints require session token:

**Header:**
```
Authorization: Bearer <CLAUDE_SESSION_TOKEN>
```

**Query:**
```
?token=<CLAUDE_SESSION_TOKEN>
```

## Response Codes

| Code | Meaning |
|------|---------|
| 200 | Success |
| 201 | Created |
| 202 | Accepted |
| 400 | Bad Request |
| 401 | Unauthorized |
| 404 | Not Found |
| 500 | Server Error |

## Storage

Jobs stored in KV namespace: `RATE_LIMITER`
- Job data: 7-day retention
- Schedules: 1-year retention

## Documentation

- **Complete API Docs:** `AUTOMATION_ENDPOINTS.md`
- **Implementation Report:** `PHASE2_IMPLEMENTATION_REPORT.md`
- **Test Script:** `test-automation-endpoints.sh`

## Support

For issues or questions:
1. Check logs: `npx wrangler tail --format pretty`
2. Verify KV storage: `npx wrangler kv:key list --namespace-id=218feb2f99f94812974eff20bd70fc17`
3. Review documentation: `AUTOMATION_ENDPOINTS.md`
