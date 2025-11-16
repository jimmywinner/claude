# R2 Bucket Structure: Legal Team Review & Decision Document

**Date**: 2025-11-12
**Status**: Awaiting Legal Team Approval
**Purpose**: Determine optimal document organization for compliance, preservation, and accessibility

---

## Overview

We are consolidating **36 fragmented R2 buckets** into **1 organized bucket** with year-based folder structure. This document outlines the proposed structure and key legal/compliance considerations that require legal team input.

---

## Proposed Structure: Single Bucket with Year-Based Organization

**Bucket Name**: `legal-knowledge-base`

```
legal-knowledge-base/
├── case-001/2025/correspondence/
├── case-001/2025/evidence/
├── case-001/2024/correspondence/
├── case-001/2023/evidence/
├── fay-cases/2025/
├── fay-cases/2024/
├── evidence/2025/
├── evidence/2024/
├── compliance/2025/qwr/
├── compliance/2025/vod/
├── compliance/2024/qwr/
├── legal-docs/2025/
├── projects-assets/templates/
└── closing-documents/2025/
```

---

## Legal & Compliance Considerations

### 1. DOCUMENT RETENTION REQUIREMENTS

**Question for Legal Team:**
- What are the retention requirements for each document type?
- Are they governed by statute, case requirements, or internal policy?

**Examples**:
```
Document Type                          | Retention Period | Governed By
----------------------------------------|------------------|--------------------
Evidence (criminal)                    | 7-10 years       | Rules of Evidence
Evidence (civil foreclosure)           | 6+ years         | Case duration + 1 year
Court filings & correspondence         | Duration + 3-5   | Court rules
QWR responses                          | 1+ year          | RESPA 12 months
VOD responses                          | 1+ year          | FDCPA compliance
Servicer agreements                    | 7+ years         | Contract law
Loan documents                         | Loan life + 7    | Consumer Protection
Compliance documentation               | 3-7 years        | Regulatory requirements
```

**Recommendation**: 
Create a retention.json file in the bucket root documenting retention periods:
```json
{
  "case-001/evidence": "10 years from case closure",
  "fay-cases/evidence": "7 years from case closure",
  "compliance/qwr": "3 years from response date",
  "compliance/vod": "3 years from response date",
  "legal-docs/servicer-agreements": "7 years from execution"
}
```

---

### 2. EVIDENCE PRESERVATION & INTEGRITY

**Question for Legal Team:**
- Do we need immutable/write-once-read-many (WORM) storage for evidence?
- Should evidence have tamper-evident documentation?

**Consideration**: R2 supports Object Lock for WORM compliance:
```
Enable for:
✓ case-001/evidence/
✓ evidence/ (all types)
✓ compliance/ (immutable record of QWR/VOD)

Disable for:
- projects-assets/ (can be updated)
- legal-docs/ (can be updated with versions)
```

**Recommendation**:
```bash
# Enable object lock on evidence folders
# Set retention period matching case retention requirements
```

---

### 3. AUDIT TRAIL & CHAIN OF CUSTODY

**Question for Legal Team:**
- Do we need to track who accessed/modified each document?
- Should we maintain a chain of custody log?

**R2 Features**:
- ✅ Access logs (via Cloudflare API)
- ✅ Versioning (track document changes)
- ✅ CloudFlare audit logs (who accessed what, when)

**Recommendation**:
1. Enable versioning on evidence folders (case-001/evidence, evidence/)
2. Configure CloudFlare audit logging
3. Store access logs in database (document_audit_log table)
4. Create quarterly audit reports

---

### 4. PRIVILEGE & CONFIDENTIALITY

**Question for Legal Team:**
- Which documents contain attorney-client privilege information?
- Which documents contain work product?
- Do privilege documents need separate access controls?

**Current Structure**:
```
All documents in one bucket = same access control
```

**If privilege separation needed**:
```
Option A: Separate folder with restricted access
  legal-knowledge-base/PRIVILEGED/attorney-work-product/
  legal-knowledge-base/PRIVILEGED/attorney-correspondence/

Option B: Encryption at rest with restricted decryption keys
  legal-knowledge-base/case-001/evidence/
  (All files encrypted, only privilege team has decryption key)

Option C: Separate bucket (defeats single-bucket simplicity)
```

**Recommendation**: 
Start with single bucket + folder-level access control. Escalate to separate bucket only if privilege separation required.

---

### 5. COMPLIANCE DOCUMENT ORGANIZATION

**Question for Legal Team:**
- Should QWR responses be organized by:
  - ✓ Year (proposed): compliance/2025/qwr/
  - ✓ Creditor: compliance/2025/qwr/jpmorgan/, compliance/2025/qwr/fay/
  - ✓ Status: compliance/2025/qwr/responses-60day/, compliance/2025/qwr/responses-overdue/

**Current Buckets** (show current approach):
```
qwr-responses-60day/         # Status-based
qwr-responses-overdue/       # Status-based
qwr-responses-fay/           # Creditor-based
vod-responses-timeline/      # Timeline-based
```

**Proposed Structure** (year + detailed organization):
```
compliance/
├── 2025/
│   ├── qwr/
│   │   ├── requests/
│   │   ├── responses-60day/
│   │   ├── responses-overdue/
│   │   └── responses-submitted/
│   ├── vod/
│   │   ├── fdcpa-30day/
│   │   ├── responses/
│   │   └── timeline/
│   └── respa/
│       ├── 60day-violations/
│       └── responses/
├── 2024/
│   ├── qwr/
│   ├── vod/
│   └── respa/
└── 2023/
```

**Recommendation**: 
Organize by Year → Type → Status. This allows:
- ✅ Annual compliance reporting (pull compliance/2025/*)
- ✅ Status tracking (which responses are overdue?)
- ✅ Multi-year queries (all QWRs across years)

---

### 6. MULTI-YEAR CASE ORGANIZATION

**Question for Legal Team:**
- Should case-001 documents span multiple years (current structure)?
- Or should closed years be archived separately?

**Current**: case-001/2025/, case-001/2024/, case-001/2023/
**Benefits**:
- ✅ Easy case history (all case-001 docs in one path)
- ✅ Historical tracking (see evolution over years)
- ✅ Archive older years when case closes

**Recommendation**: Keep multi-year structure. When case closes, mark closed years for archival.

---

### 7. FAY CASE HANDLING

**Question for Legal Team:**
- FAY cases appear to span 2023-2025. Should they be:
  - ✓ One folder tree: fay-cases/2023/, fay-cases/2024/, fay-cases/2025/
  - ✓ Separate from case-001
  - ✓ Further subdivided by FAY creditor/branch?

**Current**: 
```
legal-fay-2023-2024/      # By year
legal-fay-2025-current/   # By year
qwr-requests-fay/         # By type (FAY specific)
```

**Proposed**:
```
fay-cases/
├── 2025/
│   ├── correspondence/
│   ├── evidence/
│   ├── qwr-requests/
│   └── servicer-docs/
├── 2024/
└── 2023/
```

**Recommendation**: 
Consolidate FAY under fay-cases/ with year-based structure. Clearer than spread across multiple buckets.

---

### 8. ARCHIVAL & DESTRUCTION STRATEGY

**Question for Legal Team:**
- When should documents be archived (moved to cold storage)?
- What is the destruction timeline after archival?
- Do we need signed destruction certificates?

**Proposed Timeline**:
```
Active Year (current):         case-001/2025/
Recent Years (2-3 years):      case-001/2024/, case-001/2023/  [Standard Tier]
Closed Cases (3+ years):       case-001/2022/ and older        [Archive Tier - Glacier]
Destroyed:                     Certificate signed, physically verified
```

**R2 Support**:
- ✅ Lifecycle policies (auto-move to cold storage)
- ✅ Expiration policies (auto-delete after retention expires)
- ✅ Archive notification (email before deletion)

**Recommendation**:
```json
{
  "case-001/2025": "Standard - Active case year",
  "case-001/2024": "Standard - Recent year",
  "case-001/2023": "Standard - Recent year",
  "case-001/2022": "Archive (Glacier) - Move after 1 year inactivity",
  "case-001/2021 and older": "Pending destruction after retention expires"
}
```

---

### 9. SEARCH & DISCOVERY REQUIREMENTS

**Question for Legal Team:**
- Do you need to be able to search/discover documents by:
  - ✓ Year: compliance/2025/ all QWRs from 2025
  - ✓ Type: compliance/*/qwr/ all QWRs across all years
  - ✓ Status: evidence/*/criminal/fay-era/ all FAY criminal evidence
  - ✓ Case: case-001/2025/ all case-001 docs from 2025
  - ✓ Date range: case-001/20*/evidence/ all evidence across decades

**Proposed Index** (in database):
```sql
case_documents table tracks:
- file_path: "case-001/2025/evidence/criminal/file.pdf"
- document_type: "evidence"
- case_id: "case-001"
- category: "criminal"
- year: 2025
- date_uploaded: timestamp
- searchable_content: indexed for full-text search
```

**Recommendation**: 
Structure supports efficient queries. Database indexing handles search/discovery.

---

### 10. REGULATORY & AUDIT REQUIREMENTS

**Question for Legal Team:**
- Are we subject to discovery obligations (state/federal litigation)?
- Do regulatory bodies require document preservation notices?
- Should we maintain immutable copies for compliance?

**Recommended Practices**:
```
1. Legal Hold: Place folder under legal hold when litigation begins
   legal-knowledge-base/case-001/2025/[LEGAL_HOLD_ACTIVE]

2. Preservation Notice: Document preservation in writing
   Store notice in: legal-knowledge-base/COMPLIANCE/legal-holds.json

3. Audit Trail: Maintain immutable access log
   Cloudflare audit logs + database audit trail

4. Destruction Certificate: Sign-off before deleting retained docs
   legal-knowledge-base/COMPLIANCE/destruction-certificates/[date].json
```

**Recommendation**:
Implement legal hold markers in folder structure and database.

---

## Decision Matrix: What Legal Team Must Decide

| Item | Decision | Impact | Recommendation |
|------|----------|--------|-----------------|
| **Retention by Type** | Define periods for each doc type | Compliance/legal liability | Create retention.json |
| **Evidence Immutability** | Enable WORM for evidence folders? | Evidence integrity | YES - enable for evidence/ |
| **Privilege Separation** | Separate bucket for attorney work? | Access control | NO - start with single bucket |
| **Audit Requirements** | Track all document access? | Compliance reporting | YES - enable audit logs |
| **Destruction Certificates** | Required before deletion? | Compliance documentation | YES - maintain records |
| **Archive Timeline** | When to move to cold storage? | Cost optimization | 3+ years after last activity |
| **Search/Discovery** | Full-text indexing needed? | Litigation support | YES - database indexes |
| **Legal Hold Capability** | Ability to freeze folders? | Litigation readiness | YES - database flag + folder marker |
| **Multi-year Cases** | Keep case docs across years? | Historical tracking | YES - proposed structure |
| **FAY Case Organization** | Consolidate under fay-cases/? | Simplification | YES - proposed structure |

---

## Implementation Checklist: Awaiting Legal Approval

### Phase 1: Approval
- [ ] Legal team reviews this document
- [ ] Legal team approves proposed structure
- [ ] Legal team confirms retention requirements
- [ ] Legal team decides on WORM/immutability needs
- [ ] Legal team confirms privilege separation not needed (or specifies requirements)

### Phase 2: Configuration
- [ ] Create `legal-knowledge-base` bucket
- [ ] Configure object lock (if required for evidence)
- [ ] Enable versioning on key folders
- [ ] Configure Cloudflare audit logging
- [ ] Create retention.json policy document

### Phase 3: Migration
- [ ] Organize existing docs into year-based structure
- [ ] Tag documents with metadata (type, category, year, case)
- [ ] Verify integrity (checksums) of all migrated files
- [ ] Update database records with new paths

### Phase 4: Validation
- [ ] Legal team spot-checks organized structure
- [ ] Test discovery/search functionality
- [ ] Verify audit trails are recording correctly
- [ ] Test archive/retention workflows

---

## Questions for Legal Team

**Please provide written feedback on:**

1. **Retention Requirements**
   - What is the required retention period for each document type?
   - Are there statutory minimums that override case closure dates?

2. **Evidence Integrity**
   - Do evidence documents need immutable storage (write-once)?
   - Should we maintain chain-of-custody documentation?

3. **Privilege & Confidentiality**
   - Are there attorney-client privilege documents requiring separate access?
   - Should work product be segregated?

4. **Compliance Obligations**
   - Are we subject to regulatory document preservation (SEC, CFPB, etc.)?
   - Do we need legal hold capabilities?

5. **Audit & Accountability**
   - Should all document access be logged?
   - Do destruction actions require audit trail?

6. **Case Organization**
   - Is multi-year case organization (case-001/2025/, case-001/2024/) acceptable?
   - Should completed years be archived immediately or remain accessible?

7. **Approval**
   - Does the proposed year-based structure meet all legal requirements?
   - Any modifications needed before implementation?

8. **Timeline**
   - When should implementation begin?
   - Are there active cases that would be affected?

---

## Next Steps: After Legal Team Review

1. **Legal team reviews** and provides feedback on decision matrix
2. **Legal team approves** proposed structure and retention requirements
3. **I create migration plan** incorporating legal requirements
4. **Technical team implements** with legal team oversight
5. **Legal team validates** final organization before deleting old buckets

---

## Appendix: Document Type Reference

### Evidence Documents
- **Criminal Evidence**: Case evidence in criminal context (FAY era, pre-FAY, current)
- **Constitutional Evidence**: Constitutional violation evidence
- **Statutory Evidence**: Statutory violation evidence
- **Damages Evidence**: Evidence supporting damages claims
- **Consent Orders**: Court-ordered consent agreements

### Compliance Documents
- **QWR (Qualified Written Request)**: RESPA requests and responses
- **VOD (Verification of Debt)**: FDCPA debt verification documents
- **FDCPA**: Fair Debt Collection Practices Act compliance
- **RESPA**: Real Estate Settlement Procedures Act compliance

### Legal Documents
- **Servicer Agreements**: Agreements with loan servicers
- **Court Filings**: Court documents and correspondence
- **Legal Research**: Case law, statutes, legal analysis
- **Procedural Documents**: Process documentation, checklists

### Case Documents
- **Correspondence**: Communication with opposing counsel, courts, parties
- **Loan Documents**: Original loan documents and modifications
- **Title Documents**: Property title and ownership documentation

---

## Document History

| Date | Version | Changes | Status |
|------|---------|---------|--------|
| 2025-11-12 | 1.0 | Initial draft for legal team review | Awaiting Approval |

---

**Ready for Legal Team Review**

Please forward this document to your legal team and provide feedback on the decision matrix above. Once approved, I'll proceed with the technical implementation.

