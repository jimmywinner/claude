# Legal Team Database Schema for Cloudflare D1

**Date**: 2025-11-12
**Status**: Awaiting Legal Team Approval & Database Review
**Purpose**: Integrate legal team specialists into D1 database for case management and expertise tracking

---

## Overview

This schema design allows you to:
- ✅ Store all 10 individual legal specialists with contact info and expertise
- ✅ Track 7 Tier 3 expert teams and their specializations
- ✅ Assign legal specialists to cases and projects
- ✅ Query which legal expert handles each case
- ✅ Track expertise areas and consultation history
- ✅ Integrate with existing projects/cases tables
- ✅ Support audit trails for legal work

---

## Database Tables

### 1. **legal_specialists** - Individual Legal Team Members

Stores information about each legal specialist (@sarah, @marcus, @elena, etc.)

```sql
CREATE TABLE legal_specialists (
  id TEXT PRIMARY KEY,                        -- Unique ID (e.g., "legal-sarah-001")
  name TEXT NOT NULL,                         -- Full name (e.g., "Sarah Chen")
  handle TEXT UNIQUE NOT NULL,                -- ZK handle (e.g., "@sarah")
  title TEXT,                                 -- Job title (e.g., "Constitutional Law Specialist")
  email TEXT,                                 -- Contact email
  phone TEXT,                                 -- Contact phone
  bar_license TEXT,                           -- Bar license number
  bar_states TEXT,                            -- Comma-separated bar states
  primary_specialization TEXT,                -- Main expertise area
  bio TEXT,                                   -- Professional background
  status TEXT DEFAULT 'active',               -- active/inactive/on-leave
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  zk_note_id TEXT                             -- Link to ZK note if exists
);

-- Index for quick lookups
CREATE INDEX idx_legal_specialists_handle ON legal_specialists(handle);
CREATE INDEX idx_legal_specialists_specialization ON legal_specialists(primary_specialization);
```

**Sample Data**:
```sql
INSERT INTO legal_specialists VALUES
('legal-sarah-001', 'Sarah Chen', '@sarah', 'Constitutional Law Specialist', 
 'sarah.chen@legal.com', '512-555-0101', 'TX123456', 'TX,NY,CA', 
 'Constitutional Law', 'Federal constitutional expertise...', 'active', NOW(), NOW(), NULL),
 
('legal-elena-001', 'Elena Rodriguez', '@elena', 'CFPB Regulatory Expert',
 'elena.rodriguez@legal.com', '512-555-0102', 'TX654321', 'TX,DC',
 'Federal Compliance & CFPB', 'Regulatory enforcement expertise...', 'active', NOW(), NOW(), NULL),
 
('legal-rachel-001', 'Rachel Green', '@rachel', 'Forensic Document Analyst',
 'rachel.green@legal.com', '512-555-0103', 'TX789012', 'TX',
 'Forensic Document Analysis', 'Evidence analysis and preservation...', 'active', NOW(), NOW(), NULL);
```

---

### 2. **legal_specializations** - Expertise Areas

Maps specialization names to descriptions and related legal domains

```sql
CREATE TABLE legal_specializations (
  id TEXT PRIMARY KEY,                        -- Unique ID (e.g., "spec-constitutional")
  name TEXT UNIQUE NOT NULL,                  -- Specialization name
  category TEXT,                              -- Category (litigation, regulatory, compliance)
  description TEXT,                           -- What this specialization covers
  related_statutes TEXT,                      -- Comma-separated relevant laws
  tier_level INTEGER,                         -- 1=fundamental, 2=advanced, 3=expert
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Index for searching specializations
CREATE INDEX idx_specializations_category ON legal_specializations(category);
CREATE INDEX idx_specializations_tier ON legal_specializations(tier_level);
```

**Sample Data**:
```sql
INSERT INTO legal_specializations VALUES
('spec-constitutional', 'Constitutional Law', 'litigation', 
 'Federal constitutional violations, due process, property rights', 
 'U.S. Const Art. 4 Sec. 4,Fifth Amendment,Fourteenth Amendment', 1, NOW()),
 
('spec-cfpb-compliance', 'CFPB Regulatory Compliance', 'regulatory',
 'Consumer Financial Protection Bureau enforcement, consent orders, regulations',
 'Dodd-Frank,SCRA,ECOA,FCRA,FDCPA', 2, NOW()),
 
('spec-forensic-documents', 'Forensic Document Analysis', 'litigation',
 'Document tampering, evidence preservation, chain of custody',
 'Evidence Rules,Hearsay Rules,Authentication', 1, NOW());
```

---

### 3. **legal_specialist_expertise** - Many-to-Many Mapping

Links specialists to their areas of expertise (one specialist may have multiple specializations)

```sql
CREATE TABLE legal_specialist_expertise (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  specialist_id TEXT NOT NULL,                -- Foreign key to legal_specialists
  specialization_id TEXT NOT NULL,            -- Foreign key to legal_specializations
  expertise_level TEXT,                       -- expert/advanced/competent
  years_of_experience INTEGER,                -- Years in this specialty
  certification TEXT,                         -- Any relevant certifications
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (specialist_id) REFERENCES legal_specialists(id),
  FOREIGN KEY (specialization_id) REFERENCES legal_specializations(id),
  UNIQUE(specialist_id, specialization_id)
);

-- Indexes for efficient querying
CREATE INDEX idx_specialist_expertise_specialist ON legal_specialist_expertise(specialist_id);
CREATE INDEX idx_specialist_expertise_specialization ON legal_specialist_expertise(specialization_id);
```

**Sample Data**:
```sql
INSERT INTO legal_specialist_expertise VALUES
(NULL, 'legal-sarah-001', 'spec-constitutional', 'expert', 12, 'Constitutional Law Certification', NOW()),
(NULL, 'legal-elena-001', 'spec-cfpb-compliance', 'expert', 8, 'CFPB Enforcement Certification', NOW()),
(NULL, 'legal-rachel-001', 'spec-forensic-documents', 'expert', 10, 'Forensic Document Analysis Cert', NOW());
```

---

### 4. **legal_teams** - Tier 3 Expert Team Groups

Stores the 7 Tier 3 expert teams and their characteristics

```sql
CREATE TABLE legal_teams (
  id TEXT PRIMARY KEY,                        -- Team ID (e.g., "team-cfpb-regulatory")
  name TEXT UNIQUE NOT NULL,                  -- Team name
  description TEXT,                           -- What this team does
  lead_specialist_id TEXT,                    -- Who leads this team
  specializations TEXT,                       -- Comma-separated specialization IDs
  tier_level INTEGER DEFAULT 3,               -- Always 3 for expert teams
  project_uuid TEXT,                          -- Claude Projects UUID if applicable
  status TEXT DEFAULT 'active',               -- active/inactive
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (lead_specialist_id) REFERENCES legal_specialists(id)
);

-- Indexes
CREATE INDEX idx_legal_teams_tier ON legal_teams(tier_level);
CREATE INDEX idx_legal_teams_specializations ON legal_teams(specializations);
```

**Sample Data**:
```sql
INSERT INTO legal_teams VALUES
('team-cfpb-regulatory', 'CFPB Regulatory Expert Team',
 'Specializes in CFPB enforcement actions, consent orders, regulatory compliance',
 'legal-elena-001', 'spec-cfpb-compliance,spec-mortgage-servicing',
 3, '0198ce74-9382-721a-9e11-b2818c693508', 'active', NOW(), NOW()),
 
('team-constitutional', 'Constitutional Expert Team',
 'Analyzes constitutional violations in lending and foreclosure practices',
 'legal-sarah-001', 'spec-constitutional,spec-property-law',
 3, '0198ce74-313b-7002-b832-acd18349d12e', 'active', NOW(), NOW()),
 
('team-forensic-docs', 'Forensic Document Analysis Team',
 'Identifies document tampering, analyzes evidence integrity, preserves chain of custody',
 'legal-rachel-001', 'spec-forensic-documents',
 3, NULL, 'active', NOW(), NOW());
```

---

### 5. **legal_team_members** - Many-to-Many Team Membership

Links specialists to the teams they participate in

```sql
CREATE TABLE legal_team_members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  team_id TEXT NOT NULL,                      -- Foreign key to legal_teams
  specialist_id TEXT NOT NULL,                -- Foreign key to legal_specialists
  role TEXT,                                  -- lead/contributor/consultant
  joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (team_id) REFERENCES legal_teams(id),
  FOREIGN KEY (specialist_id) REFERENCES legal_specialists(id),
  UNIQUE(team_id, specialist_id)
);

-- Indexes
CREATE INDEX idx_team_members_team ON legal_team_members(team_id);
CREATE INDEX idx_team_members_specialist ON legal_team_members(specialist_id);
```

---

### 6. **legal_assignments** - Case/Project Assignments

Tracks which legal specialists are assigned to which cases or projects

```sql
CREATE TABLE legal_assignments (
  id TEXT PRIMARY KEY,                        -- Assignment ID
  case_id TEXT,                               -- Link to cases table (nullable for projects)
  project_id TEXT,                            -- Link to projects table (nullable for cases)
  specialist_id TEXT,                         -- Foreign key to legal_specialists
  team_id TEXT,                               -- Foreign key to legal_teams (nullable)
  role TEXT,                                  -- lead-counsel/supporting/consultant/expert-witness
  specialization_applied TEXT,                -- Which specialization is being used
  assigned_date TIMESTAMP,                    -- When assignment began
  completion_date TIMESTAMP,                  -- When assignment ends (nullable if ongoing)
  status TEXT DEFAULT 'active',               -- active/pending-review/completed/on-hold
  notes TEXT,                                 -- Assignment notes/context
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (specialist_id) REFERENCES legal_specialists(id),
  FOREIGN KEY (team_id) REFERENCES legal_teams(id)
);

-- Indexes for efficient queries
CREATE INDEX idx_assignments_case ON legal_assignments(case_id);
CREATE INDEX idx_assignments_project ON legal_assignments(project_id);
CREATE INDEX idx_assignments_specialist ON legal_assignments(specialist_id);
CREATE INDEX idx_assignments_status ON legal_assignments(status);
```

**Sample Data**:
```sql
INSERT INTO legal_assignments VALUES
('assign-case-001-cfpb', 'case-001', NULL, 'legal-elena-001', 'team-cfpb-regulatory',
 'lead-counsel', 'spec-cfpb-compliance', NOW(), NULL, 'active',
 'Lead CFPB regulatory analysis for Case 001', NOW(), NOW()),
 
('assign-case-001-constitutional', 'case-001', NULL, 'legal-sarah-001', 'team-constitutional',
 'supporting', 'spec-constitutional', NOW(), NULL, 'active',
 'Constitutional violation evidence analysis', NOW(), NOW()),
 
('assign-case-001-documents', 'case-001', NULL, 'legal-rachel-001', 'team-forensic-docs',
 'expert-witness', 'spec-forensic-documents', NOW(), NULL, 'active',
 'Forensic analysis of case documents and evidence', NOW(), NOW());
```

---

### 7. **legal_consultation_log** - Audit Trail

Records all consultations with legal specialists (audit trail)

```sql
CREATE TABLE legal_consultation_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  specialist_id TEXT NOT NULL,                -- Foreign key to legal_specialists
  case_id TEXT,                               -- Nullable if consultation for project
  project_id TEXT,                            -- Nullable if consultation for case
  consultation_type TEXT,                     -- document-review/strategy-session/expert-analysis/deposition-prep
  topic TEXT,                                 -- What was consulted about
  duration_minutes INTEGER,                   -- Length of consultation
  findings_summary TEXT,                      -- Key findings or recommendations
  created_by TEXT,                            -- User who logged consultation
  consultation_date TIMESTAMP,                -- When consultation occurred
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (specialist_id) REFERENCES legal_specialists(id)
);

-- Indexes
CREATE INDEX idx_consultation_specialist ON legal_consultation_log(specialist_id);
CREATE INDEX idx_consultation_case ON legal_consultation_log(case_id);
CREATE INDEX idx_consultation_date ON legal_consultation_log(consultation_date);
```

---

## Integration with Existing Tables

### Update: **cases** table
Add optional legal team reference:
```sql
ALTER TABLE cases ADD COLUMN lead_legal_specialist_id TEXT;
ALTER TABLE cases ADD COLUMN primary_legal_team_id TEXT;
ALTER TABLE cases ADD FOREIGN KEY (lead_legal_specialist_id) REFERENCES legal_specialists(id);
ALTER TABLE cases ADD FOREIGN KEY (primary_legal_team_id) REFERENCES legal_teams(id);
```

### Update: **projects** table
Add optional legal team reference:
```sql
ALTER TABLE projects ADD COLUMN legal_specialist_id TEXT;
ALTER TABLE projects ADD COLUMN legal_team_id TEXT;
ALTER TABLE projects ADD FOREIGN KEY (legal_specialist_id) REFERENCES legal_specialists(id);
ALTER TABLE projects ADD FOREIGN KEY (legal_team_id) REFERENCES legal_teams(id);
```

### Update: **case_documents** table
Add legal specialist who reviewed/approved:
```sql
ALTER TABLE case_documents ADD COLUMN reviewed_by_specialist_id TEXT;
ALTER TABLE case_documents ADD COLUMN legal_review_date TIMESTAMP;
ALTER TABLE case_documents ADD COLUMN legal_review_status TEXT;
ALTER TABLE case_documents ADD FOREIGN KEY (reviewed_by_specialist_id) REFERENCES legal_specialists(id);
```

---

## REST API Endpoints (New)

After database implementation, add these endpoints to `src/integration-routes.ts`:

```
GET  /db/legal/specialists              # List all legal specialists
POST /db/legal/specialists              # Create specialist
GET  /db/legal/specialists/:id          # Get specialist details
PUT  /db/legal/specialists/:id          # Update specialist

GET  /db/legal/teams                    # List all legal teams
POST /db/legal/teams                    # Create team
GET  /db/legal/teams/:id                # Get team details

GET  /db/legal/assignments/:case_id     # Get legal assignments for case
POST /db/legal/assignments              # Create assignment

GET  /db/legal/consultation-log/:case_id # Get consultation history
POST /db/legal/consultation-log         # Log consultation

GET  /db/legal/expertise                # Get all specializations
GET  /db/legal/expert-for/:specialization  # Find experts by specialization
```

---

## Integration with R2 Bucket Organization

This schema enables:
1. **Legal review tracking** - Which specialist reviewed documents in each bucket
2. **Compliance documentation** - CFPB compliance docs organized with @elena assignment
3. **Evidence preservation** - @rachel's forensic analysis tracked with documents
4. **Constitutional violations** - @sarah's constitutional analysis linked to evidence
5. **Audit trail** - Who accessed/reviewed documents when

---

## Data Model Relationships

```
legal_specialists (1) ──→ (N) legal_specialist_expertise ──→ (1) legal_specializations
                              ↓
legal_specialists (N) ──→ legal_team_members ←── (N) legal_teams
           ↓                                              ↑
legal_assignments ─────────────────────────────────────┘
           ↓
      (cases OR projects)
           ↓
    case_documents
           ↓
  legal_consultation_log
```

---

## Sample Queries

### Find all CFPB specialists
```sql
SELECT s.* FROM legal_specialists s
JOIN legal_specialist_expertise se ON s.id = se.specialist_id
JOIN legal_specializations sp ON se.specialization_id = sp.id
WHERE sp.name = 'CFPB Regulatory Compliance';
```

### Get legal assignments for a case
```sql
SELECT s.name, s.handle, la.role, la.specialization_applied
FROM legal_assignments la
JOIN legal_specialists s ON la.specialist_id = s.id
WHERE la.case_id = 'case-001'
ORDER BY la.role DESC;
```

### Find consultation history for evidence analysis
```sql
SELECT lcl.*, s.handle, s.name
FROM legal_consultation_log lcl
JOIN legal_specialists s ON lcl.specialist_id = s.id
WHERE lcl.consultation_type = 'expert-analysis'
AND lcl.case_id = 'case-001'
ORDER BY lcl.consultation_date DESC;
```

### Get all teams led by a specialist
```sql
SELECT * FROM legal_teams
WHERE lead_specialist_id = 'legal-elena-001';
```

---

## Migration Path

1. **Phase 1**: Create legal_specialists and legal_specializations tables
2. **Phase 2**: Populate with 10 specialists and 7 teams
3. **Phase 3**: Create legal_specialist_expertise and legal_team_members linking tables
4. **Phase 4**: Create legal_assignments and legal_consultation_log for audit trail
5. **Phase 5**: Update cases/projects tables with legal references
6. **Phase 6**: Create REST API endpoints
7. **Phase 7**: Integrate with R2 bucket access tracking

---

## Questions for Legal Team Review

1. **Additional Fields?** - Should we track certifications, bar numbers, insurance, etc.?
2. **Team Structure?** - Does the specialist → team structure match your organization?
3. **Expertise Tracking?** - Should we expand to track specific case types within specializations?
4. **Consultation Logging?** - Should all consultations be logged automatically or manually?
5. **Access Control?** - Should certain specialists have restricted access to certain cases?
6. **Archive Process?** - How should inactive specialists be handled?
7. **Performance Metrics?** - Should we track case outcomes by specialist?

---

## Status

**Ready for**: 
- ✅ Legal team review and approval
- ✅ Database implementation once approved
- ✅ Integration with R2 bucket tracking
- ✅ REST API endpoint creation

**Next Steps**:
1. Legal team reviews schema and provides feedback
2. Database tables are created in D1
3. Legal specialist information is loaded
4. Case assignments are established
5. REST API endpoints go live
6. Consultation logging begins

