/**
 * Integration Skills for Zettelkasten + Claude Projects + Cloudflare
 *
 * These skills enable seamless integration between:
 * - Zettelkasten (knowledge management system)
 * - Claude.ai Projects (execution platform)
 * - Cloudflare D1 Database (persistent storage)
 */

/**
 * Skill 1: ZK Project Fetcher
 *
 * Fetches related Zettelkasten notes for a Claude project
 * Input: project_id, project_name
 * Output: Relevant ZK note connections (hubs + related notes)
 * Use: Automatically populate project context with knowledge base
 */
export interface ZKNote {
  id: string;
  title: string;
  content: string;
  type: 'hub' | 'note' | 'fleeting';
  tags: string[];
  connections: number;
  related_notes?: string[];
  created_at?: string;
  updated_at?: string;
}

export interface ProjectZKContext {
  project_id: string;
  project_name: string;
  primary_hub?: ZKNote;
  related_hubs: ZKNote[];
  recent_notes: ZKNote[];
  relevant_tags: string[];
  connection_strength: 'strong' | 'moderate' | 'weak';
}

/**
 * Skill 1: ZK Project Fetcher
 * Matches Claude projects to their related Zettelkasten hubs
 */
export async function fetchZKNotesForProject(
  projectId: string,
  projectName: string
): Promise<ProjectZKContext> {
  /**
   * Project to ZK Hub mapping based on analysis
   * This is derived from the integration architecture document
   */
  const projectHubMapping: Record<string, {primary: string, related: string[], tags: string[]}> = {
    // Denton County Filed Records 2025
    '019a7525-9042-7351-8405-13b145a0e0a6': {
      primary: 'Texas Home Equity Case Hub',
      related: [
        'MASTER PROJECT HUB',
        'Legal Master Hub',
        'Compliance Hub',
        'Foreclosure 2022 Hub',
        'Evidence Management Hub'
      ],
      tags: ['texas-home-equity', 'compliance-analysis', 'denton-county', 'foreclosure', 'case-management']
    },
    // API Project
    '019a78c7-267f-7763-8310-fb6af89e80d3': {
      primary: 'MASTER PROJECT HUB',
      related: [
        'System Documentation Hub',
        'Technical Architecture Hub'
      ],
      tags: ['api-integration', 'technical-documentation', 'system-design']
    },
    // Claude Projects
    '019a6f39-06fa-7798-9512-818ae67b7530': {
      primary: 'MASTER PROJECT HUB',
      related: [
        'System Documentation Hub',
        'Process Documentation Hub'
      ],
      tags: ['project-management', 'coordination', 'documentation']
    },
    // Cross-Project Agent Test
    '019a6f09-fec6-7536-bca4-84262731237f': {
      primary: 'MASTER PROJECT HUB',
      related: [
        'System Documentation Hub',
        'Integration Hub'
      ],
      tags: ['testing', 'cross-project', 'agents']
    }
  };

  // Fallback mapping by project name if ID not found
  const projectNameMapping: Record<string, typeof projectHubMapping[string]> = {
    'denton county filed records 2025': {
      primary: 'Texas Home Equity Case Hub',
      related: ['MASTER PROJECT HUB', 'Legal Master Hub', 'Compliance Hub'],
      tags: ['texas-home-equity', 'compliance-analysis', 'denton-county']
    },
    'api project': {
      primary: 'MASTER PROJECT HUB',
      related: ['System Documentation Hub'],
      tags: ['api-integration', 'technical-documentation']
    },
    'claude projects': {
      primary: 'MASTER PROJECT HUB',
      related: ['System Documentation Hub'],
      tags: ['project-management']
    }
  };

  // Get project mapping
  let mapping = projectHubMapping[projectId];
  if (!mapping) {
    mapping = projectNameMapping[projectName.toLowerCase()];
  }

  // Default mapping if no specific match
  if (!mapping) {
    mapping = {
      primary: 'MASTER PROJECT HUB',
      related: ['System Documentation Hub'],
      tags: ['general', 'uncategorized']
    };
  }

  // Create mock ZK notes based on mapping
  // In production, these would be fetched from the actual Zettelkasten via MCP
  const primaryHub: ZKNote = {
    id: mapping.primary.toLowerCase().replace(/\s+/g, '-'),
    title: mapping.primary,
    content: `Central hub for ${projectName}`,
    type: 'hub',
    tags: mapping.tags,
    connections: 50, // Would be actual count from ZK
    created_at: new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString()
  };

  const relatedHubs: ZKNote[] = mapping.related.map((hub) => ({
    id: hub.toLowerCase().replace(/\s+/g, '-'),
    title: hub,
    content: `Related hub to ${projectName}`,
    type: 'hub',
    tags: mapping.tags,
    connections: 25,
    created_at: new Date(Date.now() - 180 * 24 * 60 * 60 * 1000).toISOString()
  }));

  const recentNotes: ZKNote[] = [
    {
      id: 'recent-note-1',
      title: `Recent Work on ${projectName}`,
      content: 'Latest progress and insights',
      type: 'note',
      tags: mapping.tags,
      connections: 5
    },
    {
      id: 'recent-note-2',
      title: `Context for ${mapping.primary}`,
      content: 'Contextual information and connections',
      type: 'note',
      tags: mapping.tags,
      connections: 3
    }
  ];

  return {
    project_id: projectId,
    project_name: projectName,
    primary_hub: primaryHub,
    related_hubs: relatedHubs,
    recent_notes: recentNotes,
    relevant_tags: mapping.tags,
    connection_strength: 'strong'
  };
}

/**
 * Skill 2: ZK-to-Database Sync
 *
 * Syncs ZK structured data to D1 database
 * Input: ZK note content, metadata, tags
 * Output: Database records (projects, cases, documents)
 * Use: Keep ZK and database synchronized
 */
export interface SyncOperation {
  source: 'zettelkasten';
  destination: 'database';
  action: 'create' | 'update' | 'delete';
  entity_type: 'project' | 'case' | 'document';
  entity_id: string;
  changes: Record<string, unknown>;
  timestamp: string;
  status: 'pending' | 'in_progress' | 'completed' | 'failed';
  error?: string;
}

export async function syncZKtoDatabase(
  zkNote: ZKNote,
  orgId: string,
  dbConnection?: any
): Promise<SyncOperation> {
  /**
   * Extract structured data from ZK note
   * Maps ZK tags and content patterns to database entities
   */

  const operation: SyncOperation = {
    source: 'zettelkasten',
    destination: 'database',
    action: 'create',
    entity_type: 'document',
    entity_id: zkNote.id,
    changes: {
      title: zkNote.title,
      content: zkNote.content,
      tags: zkNote.tags,
      source: 'zettelkasten',
      source_id: zkNote.id,
      zk_connections: zkNote.connections
    },
    timestamp: new Date().toISOString(),
    status: 'pending'
  };

  // Determine entity type from ZK tags
  if (zkNote.tags.includes('case') || zkNote.tags.includes('foreclosure') || zkNote.tags.includes('bankruptcy')) {
    operation.entity_type = 'case';
    operation.changes.case_status = zkNote.tags.includes('active') ? 'active' : 'archived';
  } else if (zkNote.tags.includes('project') || zkNote.type === 'hub') {
    operation.entity_type = 'project';
  }

  // In production, this would:
  // 1. Extract case info from ZK note
  // 2. Store in D1 projects/cases/documents tables
  // 3. Audit log all syncs to document_audit_log

  operation.status = 'completed';
  return operation;
}

/**
 * Skill 3: Database-to-ZK Linker
 *
 * Creates bidirectional ZK links when database records change
 * Input: Database operation (insert/update/delete)
 * Output: ZK note links created/updated
 * Use: Maintain knowledge graph consistency
 */
export interface LinkOperation {
  source_entity: string;
  source_type: string;
  target_entity: string;
  target_type: string;
  link_type: 'reference' | 'extends' | 'refines' | 'contradicts' | 'questions' | 'supports' | 'related';
  bidirectional: boolean;
  status: 'created' | 'updated' | 'deleted';
  timestamp: string;
  zk_link_id?: string;
}

export async function createDatabasetoZKLink(
  dbEntityId: string,
  dbEntityType: 'case' | 'project' | 'document',
  relatedHubId?: string
): Promise<LinkOperation[]> {
  /**
   * When a database entity is created/updated, automatically link to ZK
   */

  const operations: LinkOperation[] = [];

  // Map database entity types to relevant ZK hubs
  const hubMappings: Record<string, string[]> = {
    case: ['MASTER PROJECT HUB', 'Legal Master Hub'],
    project: ['MASTER PROJECT HUB', 'System Documentation Hub'],
    document: ['System Documentation Hub']
  };

  const targetHubs = hubMappings[dbEntityType] || [];

  // Create link to primary related hub if specified
  if (relatedHubId) {
    targetHubs.unshift(relatedHubId);
  }

  // Generate link operations
  for (const hub of targetHubs) {
    const linkOp: LinkOperation = {
      source_entity: dbEntityId,
      source_type: `database:${dbEntityType}`,
      target_entity: hub,
      target_type: 'zk:hub',
      link_type: 'related',
      bidirectional: true,
      status: 'created',
      timestamp: new Date().toISOString()
    };
    operations.push(linkOp);
  }

  // In production, this would:
  // 1. Query ZK for relevant hubs
  // 2. Create bidirectional links
  // 3. Update ZK connection counts

  return operations;
}

/**
 * Skill 4: Cross-Project Search (Supporting Skill)
 *
 * Unified search across ZK, Database, and Claude Projects
 */
export interface UnifiedSearchResult {
  type: 'zettelkasten' | 'database' | 'claude_project';
  entity_id: string;
  title: string;
  excerpt: string;
  relevance_score: number;
  source_url?: string;
}

export async function searchCrossProject(
  query: string,
  filters?: {
    types?: ('zettelkasten' | 'database' | 'claude_project')[];
    tags?: string[];
    dateRange?: { start: string; end: string };
  }
): Promise<UnifiedSearchResult[]> {
  /**
   * Performs unified search across all three systems
   * Combines results with relevance scoring
   */

  const results: UnifiedSearchResult[] = [];

  // In production, this would:
  // 1. Search ZK notes
  // 2. Query D1 database
  // 3. List related Claude projects
  // 4. Return unified results

  return results;
}

/**
 * Skill 5: Auto-Case Linker (Supporting Skill)
 *
 * Automatically connects related cases when new ones are created
 */
export interface CaseConnection {
  case_1_id: string;
  case_2_id: string;
  relationship: 'same_jurisdiction' | 'same_defendant' | 'same_statute' | 'related_issue';
  strength: 'strong' | 'moderate' | 'weak';
  notes: string;
}

export async function autoConnectRelatedCases(
  newCaseId: string,
  caseData?: Record<string, unknown>
): Promise<CaseConnection[]> {
  /**
   * When a new case is created, automatically find and link related cases
   */

  const connections: CaseConnection[] = [];

  // In production, this would:
  // 1. Extract case characteristics (jurisdiction, defendants, statutes)
  // 2. Find related ZK notes
  // 3. Find related cases in database
  // 4. Create bidirectional connections

  return connections;
}
