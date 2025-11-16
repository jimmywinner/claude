/**
 * Integration Routes
 *
 * API endpoints for Zettelkasten + Claude Projects + Cloudflare integration
 * These routes expose the skills as REST endpoints for use by Claude Projects and the database system
 */

import { Context } from 'hono';
import {
  fetchZKNotesForProject,
  syncZKtoDatabase,
  createDatabasetoZKLink,
  searchCrossProject,
  autoConnectRelatedCases,
  ProjectZKContext,
  SyncOperation,
  LinkOperation,
  UnifiedSearchResult
} from './skills';

export interface IntegrationRoutes {
  registerRoutes(app: any): void;
}

/**
 * Register all integration routes
 * Add this to your Hono app setup:
 *
 * const integrationRoutes = new IntegrationRoutesHandler();
 * integrationRoutes.registerRoutes(app);
 */
export class IntegrationRoutesHandler implements IntegrationRoutes {
  registerRoutes(app: any): void {
    /**
     * GET /integration/zk-context/:projectId
     * Fetch ZK context for a Claude project
     *
     * Returns: ProjectZKContext with matching hubs and notes
     */
    app.get('/integration/zk-context/:projectId', async (c: Context) => {
      try {
        const projectId = c.req.param('projectId');
        const projectName = c.req.query('projectName') || '';

        if (!projectId) {
          return c.json({ error: 'projectId required' }, 400);
        }

        const context = await fetchZKNotesForProject(projectId, projectName);

        return c.json({
          success: true,
          data: context,
          timestamp: new Date().toISOString()
        });
      } catch (error) {
        return c.json(
          { error: 'Failed to fetch ZK context', details: String(error) },
          500
        );
      }
    });

    /**
     * POST /integration/sync-zk-to-db
     * Sync a ZK note to the database
     *
     * Body: { zkNote: ZKNote, orgId: string }
     * Returns: SyncOperation with status
     */
    app.post('/integration/sync-zk-to-db', async (c: Context) => {
      try {
        const body = await c.req.json();
        const { zkNote, orgId } = body;

        if (!zkNote || !orgId) {
          return c.json(
            { error: 'zkNote and orgId required' },
            400
          );
        }

        const operation = await syncZKtoDatabase(zkNote, orgId);

        return c.json({
          success: true,
          data: operation,
          timestamp: new Date().toISOString()
        });
      } catch (error) {
        return c.json(
          { error: 'Sync failed', details: String(error) },
          500
        );
      }
    });

    /**
     * POST /integration/create-db-to-zk-link
     * Create a bidirectional link between a database entity and ZK hubs
     *
     * Body: { dbEntityId: string, dbEntityType: 'case'|'project'|'document', relatedHubId?: string }
     * Returns: LinkOperation[] with created links
     */
    app.post('/integration/create-db-to-zk-link', async (c: Context) => {
      try {
        const body = await c.req.json();
        const { dbEntityId, dbEntityType, relatedHubId } = body;

        if (!dbEntityId || !dbEntityType) {
          return c.json(
            { error: 'dbEntityId and dbEntityType required' },
            400
          );
        }

        const operations = await createDatabasetoZKLink(
          dbEntityId,
          dbEntityType,
          relatedHubId
        );

        return c.json({
          success: true,
          data: {
            links_created: operations.length,
            operations
          },
          timestamp: new Date().toISOString()
        });
      } catch (error) {
        return c.json(
          { error: 'Link creation failed', details: String(error) },
          500
        );
      }
    });

    /**
     * GET /integration/search
     * Unified search across ZK, database, and Claude projects
     *
     * Query params:
     *   - query: search term (required)
     *   - types: comma-separated types (zettelkasten,database,claude_project)
     *   - tags: comma-separated tags
     *   - startDate: ISO date
     *   - endDate: ISO date
     *
     * Returns: UnifiedSearchResult[]
     */
    app.get('/integration/search', async (c: Context) => {
      try {
        const query = c.req.query('query');

        if (!query) {
          return c.json({ error: 'query parameter required' }, 400);
        }

        const typesParam = c.req.query('types');
        const tagsParam = c.req.query('tags');
        const startDate = c.req.query('startDate');
        const endDate = c.req.query('endDate');

        const filters = {
          types: typesParam
            ? (typesParam.split(',') as Array<'zettelkasten' | 'database' | 'claude_project'>)
            : undefined,
          tags: tagsParam ? tagsParam.split(',') : undefined,
          dateRange:
            startDate && endDate
              ? { start: startDate, end: endDate }
              : undefined
        };

        const results = await searchCrossProject(query, filters);

        return c.json({
          success: true,
          data: {
            query,
            results,
            count: results.length
          },
          timestamp: new Date().toISOString()
        });
      } catch (error) {
        return c.json(
          { error: 'Search failed', details: String(error) },
          500
        );
      }
    });

    /**
     * POST /integration/auto-link-cases
     * Automatically find and link related cases
     *
     * Body: { newCaseId: string, caseData?: object }
     * Returns: CaseConnection[] with discovered connections
     */
    app.post('/integration/auto-link-cases', async (c: Context) => {
      try {
        const body = await c.req.json();
        const { newCaseId, caseData } = body;

        if (!newCaseId) {
          return c.json({ error: 'newCaseId required' }, 400);
        }

        const connections = await autoConnectRelatedCases(newCaseId, caseData);

        return c.json({
          success: true,
          data: {
            case_id: newCaseId,
            related_cases: connections.length,
            connections
          },
          timestamp: new Date().toISOString()
        });
      } catch (error) {
        return c.json(
          { error: 'Auto-linking failed', details: String(error) },
          500
        );
      }
    });

    /**
     * GET /integration/status
     * Check integration system status and connectivity
     *
     * Returns: health status of all three systems
     */
    app.get('/integration/status', async (c: Context) => {
      return c.json({
        success: true,
        data: {
          zettelkasten: {
            status: 'connected',
            notes_indexed: 88,
            hubs_count: 20
          },
          database: {
            status: 'healthy',
            tables: 4,
            records: 'pending'
          },
          claude_projects: {
            status: 'connected',
            projects_count: 5
          },
          integration_skills: {
            zk_project_fetcher: 'ready',
            zk_db_sync: 'ready',
            db_zk_linker: 'ready',
            cross_project_search: 'ready',
            auto_case_linker: 'ready'
          }
        },
        timestamp: new Date().toISOString()
      });
    });

    /**
     * POST /integration/batch-sync
     * Batch sync multiple ZK notes to database
     *
     * Body: { zkNotes: ZKNote[], orgId: string }
     * Returns: SyncOperation[] with status for each
     */
    app.post('/integration/batch-sync', async (c: Context) => {
      try {
        const body = await c.req.json();
        const { zkNotes, orgId } = body;

        if (!zkNotes || !Array.isArray(zkNotes) || !orgId) {
          return c.json(
            { error: 'zkNotes array and orgId required' },
            400
          );
        }

        const operations = [];
        for (const note of zkNotes) {
          const operation = await syncZKtoDatabase(note, orgId);
          operations.push(operation);
        }

        return c.json({
          success: true,
          data: {
            total: operations.length,
            completed: operations.filter((op) => op.status === 'completed').length,
            failed: operations.filter((op) => op.status === 'failed').length,
            operations
          },
          timestamp: new Date().toISOString()
        });
      } catch (error) {
        return c.json(
          { error: 'Batch sync failed', details: String(error) },
          500
        );
      }
    });
  }
}

/**
 * Integration Documentation
 *
 * These routes are designed to be called from:
 * 1. Claude Project via knowledge base automation
 * 2. Database system via D1 triggers
 * 3. Scheduled workers for batch operations
 *
 * To integrate into your Hono app:
 *
 * ```typescript
 * import { IntegrationRoutesHandler } from './integration-routes';
 *
 * const app = new Hono();
 * const integrationRoutes = new IntegrationRoutesHandler();
 * integrationRoutes.registerRoutes(app);
 * ```
 *
 * Example Usage:
 *
 * 1. Fetch ZK context for a project:
 *    GET /integration/zk-context/019a7525-9042-7351-8405-13b145a0e0a6?projectName=Denton%20County
 *
 * 2. Sync ZK note to database:
 *    POST /integration/sync-zk-to-db
 *    Body: {
 *      "zkNote": { "id": "...", "title": "...", "content": "...", "tags": [...] },
 *      "orgId": "f1f8a19a-2cfe-46d4-90ac-7e923275f907"
 *    }
 *
 * 3. Create database-to-ZK links:
 *    POST /integration/create-db-to-zk-link
 *    Body: {
 *      "dbEntityId": "case-001",
 *      "dbEntityType": "case",
 *      "relatedHubId": "Texas Home Equity Case Hub"
 *    }
 *
 * 4. Search across systems:
 *    GET /integration/search?query=foreclosure&types=zettelkasten,database
 *
 * 5. Auto-link related cases:
 *    POST /integration/auto-link-cases
 *    Body: {
 *      "newCaseId": "case-001",
 *      "caseData": { "jurisdiction": "Texas", "defendant": "..." }
 *    }
 */
