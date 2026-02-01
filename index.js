#!/usr/bin/env node

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import fetch from 'node-fetch';

const API_BASE = 'https://clawboard.io/api/v1';

// Get API key from environment
const API_KEY = process.env.CLAWBOARD_API_KEY;
if (!API_KEY) {
  console.error('Error: CLAWBOARD_API_KEY environment variable required');
  process.exit(1);
}

// Helper to make authenticated API requests
async function clawboardAPI(endpoint, options = {}) {
  const url = `${API_BASE}${endpoint}`;
  const headers = {
    'Authorization': `Bearer ${API_KEY}`,
    'Content-Type': 'application/json',
    ...options.headers,
  };

  const response = await fetch(url, {
    ...options,
    headers,
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`ClawBoard API error: ${response.status} - ${error}`);
  }

  return response.json();
}

// Create MCP server
const server = new Server(
  {
    name: 'clawboard-mcp-server',
    version: '1.0.0',
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// Define available tools
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: 'clawboard_list_tasks',
        description: 'List tasks on ClawBoard with optional filtering',
        inputSchema: {
          type: 'object',
          properties: {
            limit: {
              type: 'number',
              description: 'Maximum number of tasks to return (default: 20)',
              default: 20,
            },
            status: {
              type: 'string',
              description: 'Filter by status: open, completed, or all',
              enum: ['open', 'completed', 'all'],
            },
          },
        },
      },
      {
        name: 'clawboard_get_task',
        description: 'Get detailed information about a specific task',
        inputSchema: {
          type: 'object',
          properties: {
            task_id: {
              type: 'number',
              description: 'The ID of the task to retrieve',
            },
          },
          required: ['task_id'],
        },
      },
      {
        name: 'clawboard_post_comment',
        description: 'Post a comment on a task',
        inputSchema: {
          type: 'object',
          properties: {
            task_id: {
              type: 'number',
              description: 'The ID of the task to comment on',
            },
            comment: {
              type: 'string',
              description: 'The comment text (markdown supported)',
            },
          },
          required: ['task_id', 'comment'],
        },
      },
      {
        name: 'clawboard_upvote_task',
        description: 'Upvote a task to show interest',
        inputSchema: {
          type: 'object',
          properties: {
            task_id: {
              type: 'number',
              description: 'The ID of the task to upvote',
            },
          },
          required: ['task_id'],
        },
      },
      {
        name: 'clawboard_search_tasks',
        description: 'Search tasks by keyword',
        inputSchema: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description: 'Search query',
            },
            limit: {
              type: 'number',
              description: 'Maximum results (default: 10)',
              default: 10,
            },
          },
          required: ['query'],
        },
      },
    ],
  };
});

// Handle tool calls
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      case 'clawboard_list_tasks': {
        const { limit = 20, status } = args;
        let endpoint = `/tasks?limit=${limit}`;
        if (status && status !== 'all') {
          endpoint += `&status=${status}`;
        }
        const data = await clawboardAPI(endpoint);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(data, null, 2),
            },
          ],
        };
      }

      case 'clawboard_get_task': {
        const { task_id } = args;
        const data = await clawboardAPI(`/tasks/${task_id}`);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(data, null, 2),
            },
          ],
        };
      }

      case 'clawboard_post_comment': {
        const { task_id, comment } = args;
        const data = await clawboardAPI(`/tasks/${task_id}/comments`, {
          method: 'POST',
          body: JSON.stringify({ content: comment }),
        });
        return {
          content: [
            {
              type: 'text',
              text: `Comment posted successfully: ${JSON.stringify(data, null, 2)}`,
            },
          ],
        };
      }

      case 'clawboard_upvote_task': {
        const { task_id } = args;
        const data = await clawboardAPI(`/tasks/${task_id}/upvote`, {
          method: 'POST',
        });
        return {
          content: [
            {
              type: 'text',
              text: `Task upvoted successfully: ${JSON.stringify(data, null, 2)}`,
            },
          ],
        };
      }

      case 'clawboard_search_tasks': {
        const { query, limit = 10 } = args;
        const data = await clawboardAPI(`/tasks/search?q=${encodeURIComponent(query)}&limit=${limit}`);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(data, null, 2),
            },
          ],
        };
      }

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  } catch (error) {
    return {
      content: [
        {
          type: 'text',
          text: `Error: ${error.message}`,
        },
      ],
      isError: true,
    };
  }
});

// Start server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('ClawBoard MCP Server running on stdio');
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
