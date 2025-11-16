#!/bin/bash

# Test Automation Endpoints
# Usage: ./test-automation-endpoints.sh <SESSION_TOKEN>

set -e

# Configuration
WORKER_URL="https://claude-project-proxy.authorityandbrand.workers.dev"
TOKEN="${1:-}"

if [ -z "$TOKEN" ]; then
    echo "Error: Session token required"
    echo "Usage: ./test-automation-endpoints.sh <SESSION_TOKEN>"
    exit 1
fi

echo "=========================================="
echo "Testing Automation Endpoints"
echo "Worker: $WORKER_URL"
echo "=========================================="
echo ""

# Test 1: POST /automation/run-analysis
echo "Test 1: POST /automation/run-analysis"
echo "--------------------------------------"
ANALYSIS_RESPONSE=$(curl -s -X POST "$WORKER_URL/automation/run-analysis" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "full_scan": false,
    "max_projects": 5,
    "timeout_seconds": 60
  }')

echo "$ANALYSIS_RESPONSE" | python3 -c "import json, sys; print(json.dumps(json.load(sys.stdin), indent=2))"

# Extract job_id
JOB_ID=$(echo "$ANALYSIS_RESPONSE" | python3 -c "import json, sys; print(json.load(sys.stdin).get('job_id', ''))")
echo ""
echo "Job ID: $JOB_ID"
echo ""

# Test 2: GET /automation/status/:job_id
echo "Test 2: GET /automation/status/$JOB_ID"
echo "--------------------------------------"
curl -s -X GET "$WORKER_URL/automation/status/$JOB_ID" \
  -H "Authorization: Bearer $TOKEN" | \
  python3 -c "import json, sys; print(json.dumps(json.load(sys.stdin), indent=2))"
echo ""
echo ""

# Test 3: POST /automation/run-optimization (dry-run)
echo "Test 3: POST /automation/run-optimization (dry-run)"
echo "--------------------------------------"
OPTIMIZE_RESPONSE=$(curl -s -X POST "$WORKER_URL/automation/run-optimization" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "dry_run": true,
    "target_projects": [],
    "optimization_type": "all"
  }')

echo "$OPTIMIZE_RESPONSE" | python3 -c "import json, sys; print(json.dumps(json.load(sys.stdin), indent=2))"

# Extract optimization job_id
OPT_JOB_ID=$(echo "$OPTIMIZE_RESPONSE" | python3 -c "import json, sys; print(json.load(sys.stdin).get('job_id', ''))")
echo ""
echo "Optimization Job ID: $OPT_JOB_ID"
echo ""

# Test 4: POST /automation/schedule
echo "Test 4: POST /automation/schedule"
echo "--------------------------------------"
curl -s -X POST "$WORKER_URL/automation/schedule" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "action": "analyze",
    "schedule": "daily",
    "time": "02:00:00",
    "enabled": true
  }' | \
  python3 -c "import json, sys; print(json.dumps(json.load(sys.stdin), indent=2))"
echo ""
echo ""

# Test 5: GET /automation/schedules
echo "Test 5: GET /automation/schedules"
echo "--------------------------------------"
curl -s -X GET "$WORKER_URL/automation/schedules" \
  -H "Authorization: Bearer $TOKEN" | \
  python3 -c "import json, sys; print(json.dumps(json.load(sys.stdin), indent=2))"
echo ""
echo ""

# Test 6: GET /automation/history
echo "Test 6: GET /automation/history"
echo "--------------------------------------"
curl -s -X GET "$WORKER_URL/automation/history?limit=10" \
  -H "Authorization: Bearer $TOKEN" | \
  python3 -c "import json, sys; print(json.dumps(json.load(sys.stdin), indent=2))"
echo ""
echo ""

# Test 7: POST /automation/webhook (update job status)
echo "Test 7: POST /automation/webhook/$JOB_ID (simulate completion)"
echo "--------------------------------------"
curl -s -X POST "$WORKER_URL/automation/webhook/$JOB_ID" \
  -H "Content-Type: application/json" \
  -d '{
    "status": "completed",
    "results": {
      "projects_analyzed": 5,
      "issues_found": 2,
      "recommendations": ["Enable memory", "Reduce timeout"]
    },
    "progress": {
      "current": 5,
      "total": 5,
      "percent": 100
    }
  }' | \
  python3 -c "import json, sys; print(json.dumps(json.load(sys.stdin), indent=2))"
echo ""
echo ""

# Test 8: Check updated job status
echo "Test 8: GET /automation/status/$JOB_ID (after webhook)"
echo "--------------------------------------"
curl -s -X GET "$WORKER_URL/automation/status/$JOB_ID" \
  -H "Authorization: Bearer $TOKEN" | \
  python3 -c "import json, sys; print(json.dumps(json.load(sys.stdin), indent=2))"
echo ""
echo ""

# Test 9: POST /automation/process-pending
echo "Test 9: POST /automation/process-pending"
echo "--------------------------------------"
curl -s -X POST "$WORKER_URL/automation/process-pending" \
  -H "Authorization: Bearer $TOKEN" | \
  python3 -c "import json, sys; print(json.dumps(json.load(sys.stdin), indent=2))"
echo ""
echo ""

echo "=========================================="
echo "All tests completed!"
echo "=========================================="
