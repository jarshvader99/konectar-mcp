#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { KonectarClient } from './client.js';

const SERVER_NAME = 'konectar-mcp';
const SERVER_VERSION = '1.0.1';

const client = new KonectarClient();

const server = new McpServer({
  name: SERVER_NAME,
  version: SERVER_VERSION,
});

server.tool(
  'list_pins',
  'List visual QA pins left on your WordPress site. Filter by status, page URL, Post ID, or priority.',
  {
    status: z
      .enum(['open', 'in_progress', 'resolved'])
      .optional()
      .describe('Filter by pin status.'),
    url: z
      .string()
      .optional()
      .describe('Filter pins matching a specific page URL.'),
    post_id: z
      .number()
      .int()
      .positive()
      .optional()
      .describe('Filter pins linked to a WordPress Post ID.'),
    priority: z
      .enum(['low', 'normal', 'high', 'critical'])
      .optional()
      .describe('Filter by priority.'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .describe('Maximum pins to return (1-100, default 25).'),
    offset: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe('Pagination offset (default 0).'),
  },
  {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
  },
  async (args) => client.callTool('list_pins', args)
);

server.tool(
  'get_pin',
  'Get full details for a single QA pin including its annotated screenshot (native image block), CSS selector, computed styles, console/network errors, and WordPress internals (Post ID, PHP template, Gutenberg block, ACF layout, resolved theme file).',
  {
    pin_id: z
      .number()
      .int()
      .positive()
      .describe('ID of the QA pin.'),
    include_screenshot: z
      .boolean()
      .optional()
      .describe('Include the annotated screenshot as an MCP image content block (default true).'),
  },
  {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
  },
  async (args) => client.callTool('get_pin', args)
);

server.tool(
  'reply_pin',
  'Post a comment reply on a QA pin thread (optionally visible to the client on their staging Magic Link).',
  {
    pin_id: z
      .number()
      .int()
      .positive()
      .describe('ID of the QA pin.'),
    message: z
      .string()
      .min(1)
      .describe('Reply message to post on the pin thread.'),
    visible_to_client: z
      .boolean()
      .optional()
      .describe('Whether the client sees this reply on their review link (default true).'),
  },
  {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true,
  },
  async (args) => client.callTool('reply_pin', args)
);

server.tool(
  'resolve_pin',
  'Update a QA pin status (defaults to "resolved") and optionally post a client-visible resolution note summarizing the fix.',
  {
    pin_id: z
      .number()
      .int()
      .positive()
      .describe('ID of the QA pin.'),
    status: z
      .enum(['open', 'in_progress', 'resolved'])
      .optional()
      .describe('New status for the pin (default "resolved").'),
    resolution_note: z
      .string()
      .optional()
      .describe('Optional note summarizing the fix, posted to the pin thread.'),
  },
  {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
  },
  async (args) => client.callTool('resolve_pin', args)
);

server.tool(
  'get_site_context',
  'Return read-only WordPress environment metadata: WP version, PHP version, active theme, detected builders (Gutenberg/ACF/Elementor), and open QA pin counts by URL.',
  {},
  {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
  },
  async () => client.callTool('get_site_context', {})
);

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  process.stderr.write(`konectar-mcp fatal error: ${err instanceof Error ? err.stack ?? err.message : String(err)}\n`);
  process.exit(1);
});
