# R2 Migration & WORM Storage Setup Guide

**Status**: READY FOR IMPLEMENTATION
**Phase**: 2 of 4 (Database Schema ✅ → R2 Migration → WORM Storage → Automation)

---

## Overview

Consolidate 36 existing R2 buckets into a single **legal-knowledge-base** bucket with servicer-first organization and WORM (Write-Once-Read-Many) storage for evidence preservation.

---

## Step 1: Analyze Current R2 Buckets

### Current Situation
- **Total Buckets**: 36 separate buckets
- **Organization**: Overlapping/unclear structure
- **Target**: Single bucket with servicer-first organization

### Current Bucket List (Reference)
```
List of 36 buckets to consolidate:
(Specific bucket names would be listed here from your Cloudflare account)
```

---

## Step 2: Design New R2 Structure

### Target Servicer-First Organization

```
legal-knowledge-base/
├── servicers/
│   ├── fannie-mae/
│   │   ├── 2025/
│   │   │   ├── origination-documents/
│   │   │   ├── foreclosure-notices/
│   │   │   ├── correspondence/
│   │   │   └── evidence/
│   │   ├── 2024/
│   │   ├── 2023/
│   │   └── archive/               (WORM enabled)
│   │
│   ├── fay-servicing/
│   │   ├── 2025/
│   │   ├── 2024/
│   │   └── archive/               (WORM enabled)
│   │
│   ├── chase-bank/
│   │   ├── 2025/
│   │   ├── 2024/
│   │   └── archive/               (WORM enabled)
│   │
│   ├── mr-cooper/
│   │   ├── 2025/
│   │   ├── 2024/
│   │   └── archive/               (WORM enabled)
│   │
│   └── seterus/
│       ├── 2025/
│       ├── 2024/
│       └── archive/               (WORM enabled)
│
├── properties/
│   ├── 2421-deerwood-drive/
│   │   ├── title-documents/       (WORM enabled)
│   │   ├── appraisals/
│   │   ├── tax-assessments/
│   │   ├── foreclosure-records/
│   │   ├── evidence-of-fraud/
│   │   └── constitutional-violations/
│   │
│   └── [other-properties]/
│
├── cross-servicer/
│   ├── timeline-integration/
│   ├── evidence-correlation/
│   ├── damages-calculation/
│   └── settlement-tracking/
│
├── litigation-materials/
│   ├── federal-case-4-25-cv-00952/  (WORM enabled)
│   ├── bankruptcy-cases/             (WORM enabled)
│   ├── settlement-agreements/        (WORM enabled)
│   └── legal-opinions/
│
└── archive/
    ├── pre-2021/                    (WORM enabled)
    └── cold-storage/
```

---

## Step 3: Migration Strategy

### Phase 2A: Copy Data (Without Deletion)

**Option 1: Using S3 API Compatible Commands**
```bash
# Copy from source bucket to destination
aws s3 cp s3://source-bucket/ s3://legal-knowledge-base/servicers/fannie-mae/2025/ \
  --recursive \
  --endpoint-url https://s3.us.r2.cloudflarestorage.com \
  --profile cloudflare-r2
```

**Option 2: Using Cloudflare API**
```bash
# Use Cloudflare API to list and copy objects
curl -X GET https://api.cloudflare.com/client/v4/accounts/{account_id}/r2/buckets \
  -H "Authorization: Bearer {token}"
```

**Option 3: Automated Migration Script**
```bash
#!/bin/bash

# Servicer buckets to migrate
SERVICERS=("fannie-mae" "fay-servicing" "chase-bank" "mr-cooper" "seterus")

for servicer in "${SERVICERS[@]}"; do
  # Copy 2025 documents
  aws s3 cp s3://${servicer}-docs-2025/ \
    s3://legal-knowledge-base/servicers/${servicer}/2025/ \
    --recursive

  # Copy archived documents
  aws s3 cp s3://${servicer}-archive/ \
    s3://legal-knowledge-base/servicers/${servicer}/archive/ \
    --recursive
done
```

### Phase 2B: Verify Data Integrity

```bash
# Count objects in source vs destination
aws s3 ls s3://source-bucket/ --recursive | wc -l
aws s3 ls s3://legal-knowledge-base/servicers/fannie-mae/ --recursive | wc -l

# Compare file hashes
aws s3 sync s3://source-bucket/ s3://legal-knowledge-base/servicers/fannie-mae/ \
  --dryrun --delete
```

### Phase 2C: Update Application References

Update any code that references old bucket names:
```javascript
// OLD: Direct bucket references
const fannieMaeBucket = 's3://fannie-mae-docs-2025';

// NEW: Unified bucket with servicer paths
const legal_kb = 'legal-knowledge-base';
const fannieMaePath = `servicers/fannie-mae/2025/`;
const fullPath = `s3://${legal_kb}/${fannieMaePath}`;
```

---

## Step 4: WORM Storage Configuration

### What is WORM?
**Write-Once-Read-Many**: Files cannot be deleted or modified after being written. Essential for:
- Legal evidence preservation
- Regulatory compliance (CFPB, federal rules)
- Immutable audit trails
- Chain of custody protection

### WORM Configuration: Cloudflare R2 with Object Lock

**Critical Paths for WORM (Immutable)**:
```
legal-knowledge-base/servicers/*/archive/          (WORM enabled)
legal-knowledge-base/properties/*/title-documents/  (WORM enabled)
legal-knowledge-base/properties/*/evidence-of-fraud/ (WORM enabled)
legal-knowledge-base/litigation-materials/*/        (WORM enabled)
legal-knowledge-base/archive/pre-2021/              (WORM enabled)
```

**Standard Paths (No WORM)**:
```
legal-knowledge-base/servicers/*/2025/              (Editable - current year)
legal-knowledge-base/servicers/*/2024/              (Editable - recent)
legal-knowledge-base/cross-servicer/                (Editable - working)
```

### Implementation Steps

#### Step 4.1: Enable Object Lock on R2 Bucket

**Via Cloudflare Dashboard**:
1. Go to R2 → Buckets → legal-knowledge-base
2. Settings → Object Lock
3. Enable Object Lock
4. Set default retention policy

**Via Cloudflare API**:
```bash
curl -X PUT https://api.cloudflare.com/client/v4/accounts/{account_id}/r2/buckets/legal-knowledge-base \
  -H "Authorization: Bearer {token}" \
  -H "Content-Type: application/json" \
  -d '{
    "object_lock": {
      "enabled": true,
      "governance_mode": true,
      "default_retention": {
        "mode": "GOVERNANCE",
        "days": 2555  # 7 years
      }
    }
  }'
```

#### Step 4.2: Set Retention Policies by Path

**Retention Schedule**:
```
servicers/*/archive/              → 10 years (GOVERNANCE mode)
properties/*/title-documents/     → 10 years (GOVERNANCE mode)
litigation-materials/*/           → 10 years (GOVERNANCE mode)
archive/pre-2021/                 → 10 years (GOVERNANCE mode)
evidence-of-fraud/                → 10 years (GOVERNANCE mode)

servicers/*/2025/                 → 7 years  (Editable)
servicers/*/2024/                 → 7 years  (Editable)
```

#### Step 4.3: Configure Lifecycle Policies

```json
{
  "Rules": [
    {
      "Id": "archive-old-documents",
      "Status": "Enabled",
      "Filter": {
        "Prefix": "servicers/"
      },
      "Transitions": [
        {
          "Days": 730,
          "StorageClass": "DEEP_ARCHIVE"
        }
      ]
    },
    {
      "Id": "preserve-litigation-materials",
      "Status": "Enabled",
      "Filter": {
        "Prefix": "litigation-materials/"
      },
      "Noncurrent": {
        "Transitions": [
          {
            "NoncurrentDays": 90,
            "StorageClass": "GLACIER"
          }
        ]
      }
    }
  ]
}
```

---

## Step 5: Legal Hold Configuration

### Legal Hold Types

**Case Litigation Hold**:
Apply to all documents related to a specific case
```
legal-knowledge-base/litigation-materials/federal-case-4-25-cv-00952/
  → LEGAL_HOLD: ON
  → Duration: Until case resolved
  → Enforcer: Legal team (@elena, @rachel, @sarah)
```

**Servicer Investigation Hold**:
Apply to all documents from a servicer during investigation
```
legal-knowledge-base/servicers/fannie-mae/
  → LEGAL_HOLD: ON (selective)
  → Duration: 1 year from hold date
```

**Property Evidence Hold**:
Apply to all evidence at a property
```
legal-knowledge-base/properties/2421-deerwood-drive/
  → LEGAL_HOLD: ON
  → Duration: Until case final judgment + 3 years
```

### Implementation via D1 Database

Add legal hold tracking to database:
```sql
CREATE TABLE legal_holds (
  id TEXT PRIMARY KEY,
  r2_path TEXT NOT NULL,
  hold_type TEXT NOT NULL,  -- case, servicer, property
  held_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  hold_reason TEXT NOT NULL,
  enforcer_user_id TEXT NOT NULL,
  expected_release_date DATE,
  case_id TEXT,
  servicer_id TEXT,
  property_id TEXT
);

-- Track when holds are released
CREATE TABLE legal_hold_releases (
  id TEXT PRIMARY KEY,
  legal_hold_id TEXT NOT NULL,
  release_reason TEXT,
  released_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  released_by_user_id TEXT,
  FOREIGN KEY (legal_hold_id) REFERENCES legal_holds(id)
);
```

---

## Step 6: Document Metadata System

### Document ID Format

**Standard Format: DOC-YYYY-XXX**
```
DOC-2025-001  → First document filed in 2025
DOC-2024-523  → 523rd document filed in 2024
DOC-2023-001  → Pre-litigation documents
```

### File Naming Convention

```
legal-knowledge-base/
└── servicers/fannie-mae/2025/
    ├── DOC-2025-001_notice-of-default_2025-01-15.pdf
    ├── DOC-2025-002_demand-letter_2025-02-01.pdf
    ├── DOC-2025-003_affidavit-of-compliance_2025-03-15.pdf
    └── DOC-2025-004_foreclosure-notice_2025-04-01.pdf
```

### Metadata Storage

Store metadata in D1 for fast querying:
```sql
INSERT INTO document_metadata (id, document_id, file_size_bytes, file_hash_md5, extraction_status)
VALUES ('meta-001', 'DOC-2025-001', 524288, 'a1b2c3d4e5f6', 'completed');
```

---

## Step 7: Timeline Integration

### Link R2 Documents to Timeline Events

**Database Connection**:
```sql
-- In timeline_events, store R2 paths
INSERT INTO timeline_events (
  id, event_date, event_type, servicer_id,
  property_id, description, related_documents
)
VALUES (
  'event-2025-001',
  '2025-01-15',
  'notice_of_default',
  'fannie-mae-id',
  'property-2421-id',
  'Notice of Default issued',
  'DOC-2025-001,DOC-2025-002'
);
```

**R2 Path Mapping**:
```
Timeline Event: Notice of Default (2025-01-15)
├── Related Documents:
│   ├── DOC-2025-001: servicers/fannie-mae/2025/DOC-2025-001_notice-of-default.pdf
│   └── DOC-2025-002: servicers/fannie-mae/2025/DOC-2025-002_evidence.pdf
└── R2 Query: s3://legal-knowledge-base/servicers/fannie-mae/2025/DOC-2025-00*
```

---

## Step 8: Testing & Verification

### Functional Tests

```bash
# Test 1: Object Lock is enabled
curl -I https://r2.cloudflarestorage.com/legal-knowledge-base/servicers/fannie-mae/archive/test.txt

# Test 2: Document immutability
aws s3 cp test.pdf s3://legal-knowledge-base/servicers/fannie-mae/archive/
aws s3 rm s3://legal-knowledge-base/servicers/fannie-mae/archive/test.pdf
# Should fail with: "Access Denied - Locked retention"

# Test 3: Legal hold prevents deletion
aws s3 cp evidence.pdf s3://legal-knowledge-base/litigation-materials/federal-case/
aws s3 rm s3://legal-knowledge-base/litigation-materials/federal-case/evidence.pdf
# Should fail with: "Access Denied - Legal hold"
```

### Compliance Verification

```bash
# Verify WORM is working
aws s3api head-object \
  --bucket legal-knowledge-base \
  --key servicers/fannie-mae/archive/DOC-2024-001.pdf \
  --region auto \
  --endpoint-url https://s3.us.r2.cloudflarestorage.com

# Should return: ObjectLockMode: GOVERNANCE, ObjectLockRetainUntilDate: [date]
```

---

## Step 9: Security & Access Control

### Bucket Policies

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "PreventWORMBypass",
      "Effect": "Deny",
      "Principal": "*",
      "Action": [
        "s3:DeleteObject",
        "s3:DeleteObjectVersion"
      ],
      "Resource": "arn:aws:s3:::legal-knowledge-base/*",
      "Condition": {
        "StringLike": {
          "s3:x-amz-server-side-encryption": "false"
        }
      }
    },
    {
      "Sid": "RequireEncryption",
      "Effect": "Deny",
      "Principal": "*",
      "Action": "s3:PutObject",
      "Resource": "arn:aws:s3:::legal-knowledge-base/*",
      "Condition": {
        "StringNotEquals": {
          "s3:x-amz-server-side-encryption": "AES256"
        }
      }
    }
  ]
}
```

### Access Levels

```
Legal Team (@elena, @rachel, @sarah)
  → Can: Upload, Read, Create legal holds
  → Cannot: Delete, Modify

Agents (Evidence collection)
  → Can: Upload to servicer/2025/
  → Cannot: Delete, Modify older documents

Admin (Compliance)
  → Can: View all, Create holds, Release holds
  → Cannot: Delete (unless hold released)
```

---

## Step 10: Monitoring & Compliance

### Audit Logging

Enable CloudTrail logging for all R2 operations:
```json
{
  "LoggingConfig": {
    "Enabled": true,
    "TargetBucket": "audit-logs-bucket",
    "TargetPrefix": "r2-legal-knowledge-base/"
  }
}
```

### Monthly Compliance Checks

```bash
# 1. Verify all WORM paths are protected
# 2. Check legal hold status
# 3. Audit access logs
# 4. Verify no unauthorized deletions
# 5. Test disaster recovery
```

### Retention Report

Generate monthly report:
```
Legal-Knowledge-Base Retention Status
=====================================
Total Objects: [count]
Protected by WORM: [count] (xx%)
Under Legal Hold: [count] (xx%)
Ready for Archival: [count]
At Retention Limit: [count]

Servicer Breakdown:
  - Fannie Mae: [stats]
  - Fay Servicing: [stats]
  - Chase Bank: [stats]
  - Mr. Cooper: [stats]
  - Seterus: [stats]
```

---

## Implementation Timeline

| Phase | Task | Duration | Status |
|-------|------|----------|--------|
| 1 | Backup all 36 buckets | 2 days | Pending |
| 2 | Copy data to consolidated bucket | 4 days | Pending |
| 3 | Verify data integrity | 2 days | Pending |
| 4 | Enable Object Lock / WORM | 1 day | Pending |
| 5 | Configure legal holds | 1 day | Pending |
| 6 | Set lifecycle policies | 1 day | Pending |
| 7 | Security & access control | 1 day | Pending |
| 8 | Testing & verification | 2 days | Pending |
| 9 | Delete old buckets | 1 day | Pending |
| 10 | Monitoring & compliance setup | 1 day | Pending |

**Total: 16 days (approximately 2.3 weeks)**

---

## Success Criteria

- ✅ All data migrated to legal-knowledge-base bucket
- ✅ WORM storage enabled on critical paths
- ✅ Legal hold system operational
- ✅ Zero data loss (verified via checksums)
- ✅ No unauthorized deletions possible
- ✅ 10-year retention enforced on litigation materials
- ✅ Compliance audit passed
- ✅ All 36 old buckets deleted

---

## Rollback Plan

If issues occur during migration:

1. **Stop new uploads** to consolidated bucket
2. **Restore from backup** of original 36 buckets
3. **Maintain current R2 structure** until root cause resolved
4. **Investigate and document** the issue
5. **Re-plan migration** with lessons learned

---

## Support & Troubleshooting

### Common Issues

**Issue**: Copy timeout during migration
**Solution**: Use smaller batch sizes, retry failed batches

**Issue**: Object Lock validation failed
**Solution**: Ensure bucket policy allows Lock configuration

**Issue**: Legal hold preventing legitimate deletion
**Solution**: Release hold via DB record, then delete

---

## Next Steps

1. ✅ **Database schema** deployed (COMPLETE)
2. → **R2 migration** (THIS GUIDE)
3. → WORM storage configuration
4. → Automation & monitoring setup

Ready to proceed with R2 migration when you give the signal! 🚀
