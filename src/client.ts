import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

const DEFAULT_TIMEOUT_MS = 30_000;
const MCP_PATH = '/wp-json/konectar/v1/mcp';
const PROTOCOL_VERSION = '2025-03-26';

export interface KonectarConfig {
  siteUrl?: string;
  mcpToken?: string;
  wpUsername?: string;
  wpAppPassword?: string;
  timeoutMs?: number;
}

interface JsonRpcResponse {
  jsonrpc?: string;
  id?: number | string | null;
  result?: CallToolResult;
  error?: {
    code?: number;
    message?: string;
  };
}

function resolveEndpoint(rawSiteUrl: string): string {
  const trimmed = rawSiteUrl.trim().replace(/\/+$/, '');
  const parsed = new URL(trimmed);

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`KONECTAR_SITE_URL must use http:// or https:// (got ${parsed.protocol}).`);
  }

  if (parsed.pathname.replace(/\/+$/, '').endsWith(MCP_PATH)) {
    return parsed.toString();
  }

  parsed.pathname = `${parsed.pathname.replace(/\/+$/, '')}${MCP_PATH}`;
  parsed.search = '';
  parsed.hash = '';
  return parsed.toString();
}

function buildAuthHeader(config: KonectarConfig): string | null {
  const token = config.mcpToken?.trim();
  if (token) {
    return token.toLowerCase().startsWith('bearer ') ? token : `Bearer ${token}`;
  }

  const username = config.wpUsername?.trim();
  const appPassword = config.wpAppPassword?.trim();
  if (username && appPassword) {
    const encoded = Buffer.from(`${username}:${appPassword}`, 'utf8').toString('base64');
    return `Basic ${encoded}`;
  }

  return null;
}

function errorResult(message: string): CallToolResult {
  return {
    isError: true,
    content: [{ type: 'text', text: message }],
  };
}

function parseSseOrJson(rawBody: string, contentType: string): JsonRpcResponse {
  if (contentType.includes('text/event-stream')) {
    const dataLines = rawBody
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .filter((line) => line.length > 0 && line !== '[DONE]');

    if (dataLines.length === 0) {
      throw new Error('Received empty SSE response from Konectar MCP endpoint.');
    }

    return JSON.parse(dataLines[dataLines.length - 1]) as JsonRpcResponse;
  }

  return JSON.parse(rawBody) as JsonRpcResponse;
}

export class KonectarClient {
  private readonly config: KonectarConfig;
  private requestId = 1;
  private sessionId: string | null = null;

  constructor(config?: KonectarConfig) {
    this.config = config ?? {
      siteUrl: process.env.KONECTAR_SITE_URL,
      mcpToken: process.env.KONECTAR_MCP_TOKEN,
      wpUsername: process.env.KONECTAR_WP_USERNAME,
      wpAppPassword: process.env.KONECTAR_WP_APP_PASSWORD,
    };
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<CallToolResult> {
    const siteUrl = this.config.siteUrl?.trim();
    if (!siteUrl) {
      return errorResult(
        'Konectar MCP bridge is not configured: set KONECTAR_SITE_URL to your WordPress site URL (for example https://staging.example.com) and provide KONECTAR_MCP_TOKEN (or KONECTAR_WP_USERNAME and KONECTAR_WP_APP_PASSWORD). See https://konectar.dev/docs#mcp.'
      );
    }

    let endpoint: string;
    try {
      endpoint = resolveEndpoint(siteUrl);
    } catch (err) {
      return errorResult(
        `Invalid KONECTAR_SITE_URL: ${err instanceof Error ? err.message : String(err)}`
      );
    }

    const authHeader = buildAuthHeader(this.config);
    if (!authHeader) {
      return errorResult(
        'Konectar MCP bridge is missing authentication: set KONECTAR_MCP_TOKEN (generated under WordPress Admin → Konectar → MCP Setup) or both KONECTAR_WP_USERNAME and KONECTAR_WP_APP_PASSWORD.'
      );
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: authHeader,
      'MCP-Protocol-Version': PROTOCOL_VERSION,
    };

    if (this.sessionId) {
      headers['Mcp-Session-Id'] = this.sessionId;
    }

    const payload = {
      jsonrpc: '2.0',
      id: this.requestId++,
      method: 'tools/call',
      params: {
        name,
        arguments: args,
      },
    };

    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      this.config.timeoutMs ?? DEFAULT_TIMEOUT_MS
    );

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      const incomingSessionId = response.headers.get('mcp-session-id');
      if (incomingSessionId) {
        this.sessionId = incomingSessionId;
      }

      const rawBody = await response.text();
      if (!response.ok) {
        let detail = rawBody.trim().slice(0, 400);
        try {
          const parsedErr = JSON.parse(rawBody) as JsonRpcResponse;
          if (parsedErr.error?.message) {
            detail = parsedErr.error.message;
          }
        } catch {
          // Keep truncated raw body.
        }

        return errorResult(
          `Konectar WordPress MCP endpoint returned HTTP ${response.status} (${endpoint}): ${detail || 'Request failed.'}`
        );
      }

      const contentType = response.headers.get('content-type') ?? '';
      const rpc = parseSseOrJson(rawBody, contentType);

      if (rpc.error) {
        return errorResult(
          rpc.error.message ?? `Konectar MCP error (code ${rpc.error.code ?? 'unknown'}).`
        );
      }

      if (!rpc.result || !Array.isArray(rpc.result.content)) {
        return errorResult('Unexpected response shape from Konectar WordPress MCP endpoint.');
      }

      return rpc.result;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return errorResult(`Failed to reach Konectar WordPress MCP endpoint (${endpoint}): ${message}`);
    } finally {
      clearTimeout(timeout);
    }
  }
}
