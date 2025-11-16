/**
 * MCP SSE Integration for claude-project-proxy
 * Adds SSE endpoint for claude.ai custom connectors
 * Cloudflare Workers-compatible implementation
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import type { Context } from "hono";

// Create MCP server with tools that use the worker's existing API
export function createMCPServer(c: Context): Server {
  const server = new Server(
    {
      name: "claude-project-proxy",
      version: "3.0.0",
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  // Helper to make internal API calls with proper authentication
  async function callInternalAPI(endpoint: string): Promise<any> {
    const baseUrl = new URL(c.req.url).origin;
    // Use the worker's API key for internal calls since claude.ai doesn't send auth
    const apiKey = c.env.PROXY_API_KEY || "";

    const response = await fetch(`${baseUrl}${endpoint}`, {
      headers: {
        "Authorization": `Bearer ${apiKey}`,
      },
    });

    if (!response.ok) {
      throw new Error(`API error: ${response.status} ${response.statusText}`);
    }

    return response.json();
  }

  // List available tools
  server.setRequestHandler(ListToolsRequestSchema, async () => {
    return {
      tools: [
        {
          name: "list_projects",
          description: "List all Claude.ai projects",
          inputSchema: {
            type: "object",
            properties: {},
            required: [],
          },
        },
        {
          name: "get_organizations",
          description: "Get all Claude.ai organizations",
          inputSchema: {
            type: "object",
            properties: {},
            required: [],
          },
        },
        {
          name: "get_project_conversations",
          description: "Get conversations for a specific project",
          inputSchema: {
            type: "object",
            properties: {
              project_id: {
                type: "string",
                description: "The UUID of the project",
              },
            },
            required: ["project_id"],
          },
        },
        {
          name: "get_project_details",
          description: "Get detailed information about a specific project",
          inputSchema: {
            type: "object",
            properties: {
              org_id: {
                type: "string",
                description: "Organization UUID (default: f1f8a19a-2cfe-46d4-90ac-7e923275f907)",
              },
              project_id: {
                type: "string",
                description: "Project UUID",
              },
            },
            required: ["project_id"],
          },
        },
        {
          name: "worker_health",
          description: "Check worker health status",
          inputSchema: {
            type: "object",
            properties: {},
            required: [],
          },
        },
      ],
    };
  });

  // Handle tool calls
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;

    try {
      let result: any;

      switch (name) {
        case "list_projects":
          result = await callInternalAPI("/projects");
          return {
            content: [
              {
                type: "text",
                text: `Found ${result.length} projects:\n\n${result
                  .slice(0, 20)
                  .map((p: any) => `• ${p.name || "Unnamed"} (${p.uuid || "no-id"})`)
                  .join("\n")}`,
              },
            ],
          };

        case "get_organizations":
          result = await callInternalAPI("/api/organizations");
          const orgs = Array.isArray(result) ? result : [result];
          return {
            content: [
              {
                type: "text",
                text: `Found ${orgs.length} organization(s):\n\n${orgs
                  .map((org: any) => `• ${org.name || "Unnamed"} (${org.uuid || "no-id"})`)
                  .join("\n")}`,
              },
            ],
          };

        case "get_project_conversations":
          const projectId = (args as any).project_id;
          result = await callInternalAPI(`/conversations/${projectId}`);
          const conversations = Array.isArray(result) ? result : [];
          return {
            content: [
              {
                type: "text",
                text: `Found ${conversations.length} conversation(s):\n\n${conversations
                  .slice(0, 20)
                  .map((conv: any) => `• ${conv.name || "Unnamed"} (${conv.uuid || "no-id"})`)
                  .join("\n")}`,
              },
            ],
          };

        case "get_project_details":
          const orgId = (args as any).org_id || "f1f8a19a-2cfe-46d4-90ac-7e923275f907";
          const projId = (args as any).project_id;
          result = await callInternalAPI(`/api/organizations/${orgId}/projects/${projId}`);
          return {
            content: [
              {
                type: "text",
                text: `Project Details:\n\nName: ${result.name || "N/A"}\nUUID: ${
                  result.uuid || "N/A"
                }\nCreated: ${result.created_at || "N/A"}\nUpdated: ${
                  result.updated_at || "N/A"
                }`,
              },
            ],
          };

        case "worker_health":
          result = await callInternalAPI("/health");
          return {
            content: [
              {
                type: "text",
                text: `Worker Status: ${result.status || "unknown"}\nVersion: ${
                  result.version || "N/A"
                }`,
              },
            ],
          };

        default:
          throw new Error(`Unknown tool: ${name}`);
      }
    } catch (error) {
      return {
        content: [
          {
            type: "text",
            text: `Error: ${error instanceof Error ? error.message : String(error)}`,
          },
        ],
        isError: true,
      };
    }
  });

  return server;
}

// Handle SSE endpoint with Cloudflare Workers-compatible implementation
export async function handleSSE(c: Context): Promise<Response> {
  try {
    // For now, return a simple SSE endpoint that announces capabilities
    // Full MCP protocol implementation would require a more complex bidirectional setup

    const { readable, writable } = new TransformStream();
    const writer = writable.getWriter();
    const encoder = new TextEncoder();

    // Send SSE messages in the background
    (async () => {
      try {
        // Send endpoint message
        await writer.write(
          encoder.encode(
            `event: endpoint\ndata: ${JSON.stringify({ url: "/message" })}\n\n`
          )
        );

        // Send tools list
        const tools = {
          tools: [
            {
              name: "list_projects",
              description: "List all Claude.ai projects",
              inputSchema: { type: "object", properties: {}, required: [] },
            },
            {
              name: "get_organizations",
              description: "Get all Claude.ai organizations",
              inputSchema: { type: "object", properties: {}, required: [] },
            },
            {
              name: "get_project_conversations",
              description: "Get conversations for a specific project",
              inputSchema: {
                type: "object",
                properties: {
                  project_id: { type: "string", description: "The UUID of the project" },
                },
                required: ["project_id"],
              },
            },
            {
              name: "worker_health",
              description: "Check worker health status",
              inputSchema: { type: "object", properties: {}, required: [] },
            },
          ],
        };

        await writer.write(
          encoder.encode(
            `event: message\ndata: ${JSON.stringify(tools)}\n\n`
          )
        );

        // Keep connection alive
        await new Promise((resolve) => setTimeout(resolve, 30000));

        await writer.close();
      } catch (error) {
        console.error("SSE stream error:", error);
        await writer.abort(error);
      }
    })();

    return new Response(readable, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "Connection": "keep-alive",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
      },
    });
  } catch (error) {
    return c.json(
      {
        error: "SSE setup failed",
        message: error instanceof Error ? error.message : String(error),
      },
      500
    );
  }
}
