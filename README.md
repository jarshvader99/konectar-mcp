# Konectar — WordPress Visual QA MCP Server

**Give Claude Code, Claude Desktop, Cursor, Antigravity, and any MCP client direct access to live WordPress visual QA pins, annotated screenshots, DOM selectors, console/network errors, and resolved PHP template/ACF/Gutenberg file paths.**

[![Website](https://img.shields.io/badge/Website-konectar.dev-2563eb)](https://konectar.dev)
[![Documentation](https://img.shields.io/badge/Docs-konectar.dev%2Fdocs-0f172a)](https://konectar.dev/docs)
[![MCP Protocol](https://img.shields.io/badge/MCP-2025--03--26-0ea5e9)](https://modelcontextprotocol.io)
[![Transport](https://img.shields.io/badge/Transport-Streamable%20HTTP%20%7C%20Stdio-16a34a)](https://konectar.dev/wordpress-mcp-server)
[![jarshvader99/konectar-mcp MCP server](https://glama.ai/mcp/servers/jarshvader99/konectar-mcp/badges/score.svg)](https://glama.ai/mcp/servers/jarshvader99/konectar-mcp)
[![License: MIT](https://img.shields.io/badge/License-MIT-64748b)](./LICENSE)

---

## Overview

[Konectar](https://konectar.dev) is a self-hosted WordPress visual QA and feedback overlay plugin with a built-in Streamable HTTP Model Context Protocol (MCP) server exposed at:

```text
POST https://your-site.com/wp-json/konectar/v1/mcp
```

This repository ships an **MIT-licensed open-source Node.js/TypeScript stdio MCP bridge** (`src/index.ts`, `src/client.ts`, `Dockerfile`) so stdio-only clients (like **Claude Desktop** or containerized MCP runners such as **Glama**) can connect cleanly to any WordPress site running Konectar — forwarding all 5 tools and native base64 screenshot image blocks straight to your site's `/wp-json/konectar/v1/mcp` endpoint.

> **Architecture note:** The stdio bridge in this repository is 100% open source (MIT). The companion WordPress plugin's Free edition is available at [konectar.dev/download/konectar.zip](https://konectar.dev/download/konectar.zip); the built-in WordPress MCP endpoint and template/ACF/Gutenberg context mappers require **Konectar Pro** or **Konectar Agency** (WordPress 6.2+, PHP 8.1+).

---

## Try It on Glama

[![jarshvader99/konectar-mcp MCP server](https://glama.ai/mcp/servers/jarshvader99/konectar-mcp/badges/score.svg)](https://glama.ai/mcp/servers/jarshvader99/konectar-mcp)

Visit the [Konectar MCP server listing on Glama](https://glama.ai/mcp/servers/jarshvader99/konectar-mcp) to:

- Browse all 5 tools (`list_pins`, `get_pin`, `reply_pin`, `resolve_pin`, `get_site_context`) and check the server's quality score
- Test the server online before installing using [MCP Inspector](https://glama.ai/mcp/inspector)

---

## Connection Options

### Option 1: Direct Streamable HTTP *(No Node.js Required)*

Best for **Claude Code**, **Cursor**, **Antigravity**, and **Windsurf**.

**Claude Code:**

```bash
claude mcp add --transport http konectar https://your-site.com/wp-json/konectar/v1/mcp \
  --header "Authorization: Bearer knc_mcp_YOUR_TOKEN"
```

**Cursor / Antigravity / Windsurf (`mcp.json`):**

```json
{
  "mcpServers": {
    "konectar": {
      "url": "https://your-site.com/wp-json/konectar/v1/mcp",
      "headers": {
        "Authorization": "Bearer knc_mcp_YOUR_TOKEN"
      }
    }
  }
}
```

### Option 2: Stdio MCP Bridge *(Claude Desktop / Docker / Local Node.js)*

Best for **Claude Desktop** and any MCP host that launches a local stdio process or Docker image.

**Build locally (Node.js 20+):**

```bash
git clone https://github.com/jarshvader99/konectar-mcp.git
cd konectar-mcp
npm ci
npm run build
```

**Claude Desktop (`claude_desktop_config.json`):**

```json
{
  "mcpServers": {
    "konectar": {
      "command": "node",
      "args": ["/absolute/path/to/konectar-mcp/dist/index.js"],
      "env": {
        "KONECTAR_SITE_URL": "https://staging.example.com",
        "KONECTAR_MCP_TOKEN": "knc_mcp_YOUR_TOKEN"
      }
    }
  }
}
```

**Docker:**

```bash
docker build -t konectar-mcp .
docker run --rm -i \
  -e KONECTAR_SITE_URL="https://staging.example.com" \
  -e KONECTAR_MCP_TOKEN="knc_mcp_YOUR_TOKEN" \
  konectar-mcp
```

---

## Environment Variables (Stdio Bridge)

| Variable | Required | Description |
| --- | --- | --- |
| `KONECTAR_SITE_URL` | Yes (for tool calls) | Base URL of your WordPress site (e.g., `https://staging.example.com`). `/wp-json/konectar/v1/mcp` is appended automatically. |
| `KONECTAR_MCP_TOKEN` | Yes* | Dedicated bearer token generated under **WordPress Admin → Konectar → MCP Setup** (`knc_mcp_...`). |
| `KONECTAR_WP_USERNAME` | Alternative* | WordPress username (with `edit_posts` capability) when using a WordPress Application Password instead of a bearer token. |
| `KONECTAR_WP_APP_PASSWORD` | Alternative* | WordPress Application Password paired with `KONECTAR_WP_USERNAME`. |

> **Startup behavior:** The bridge boots cleanly over stdio and serves `initialize` + `tools/list` even when environment variables are unset, so MCP clients and inspectors can discover all 5 tools immediately. Calling a tool without credentials returns a structured error with setup instructions.

---

## Available MCP Tools

| Tool | Read-Only | Description |
| --- | --- | --- |
| `list_pins` | Yes | List visual QA pins with optional filters (`status`, `url`, `post_id`, `priority`, `limit`, `offset`) and resolved theme file paths. |
| `get_pin` | Yes | Fetch full details for one pin (`pin_id`, optional `include_screenshot`): CSS selector, bounding rect, computed styles, viewport, WordPress template/Gutenberg/ACF context, console/network logs, comments, and native base64 screenshot image block. |
| `reply_pin` | No | Post an AI agent reply on a pin thread (`pin_id`, `message`, optional `visible_to_client`). |
| `resolve_pin` | No | Update a pin's status (`pin_id`, optional `status`, optional client-visible `resolution_note`). |
| `get_site_context` | Yes | Return WordPress version, PHP version, Konectar version, active/parent theme, detected builders (Gutenberg/ACF/Elementor), and pin summary counts by URL. |

---

## Example AI Coding Workflow

1. **Triage open pins:** *"Call `list_pins` with `status: \"open\"` and `get_site_context`. Summarize which templates or blocks have high-priority issues."*
2. **Inspect & fix:** *"Call `get_pin` on pin `#42`, review the screenshot, CSS selector, console errors, and resolved PHP template path, then fix the root cause in my theme."*
3. **Close the loop:** *"Call `resolve_pin` on pin `#42` with a short client-friendly `resolution_note` summarizing what changed."*

---

## Development & Verification

```bash
npm ci
npm run build
npm test
```

`npm test` runs an end-to-end stdio smoke test verifying unconfigured startup (`initialize`, `tools/list`, graceful config error) and forwarding `get_pin` with Bearer authentication and native base64 image blocks against a local mock WordPress server.

---

## Security & Architecture

- **Read-only for WordPress content:** None of the 5 tools can edit posts, pages, themes, plugins, or WordPress options.
- **No data stored in the bridge:** Requests go directly from your machine/container to your WordPress site over HTTPS.
- **Zero visitor impact:** The Konectar overlay only loads for authorized reviewers or valid Magic Link sessions.
- **Local & staging domains are free:** `localhost`, `127.0.0.1`, `*.local`, `*.test`, `*.localhost`, `*.invalid`, and `*.example` never consume production license seats.

---

## Links & Support

- **Website:** [https://konectar.dev](https://konectar.dev)
- **WordPress MCP Overview:** [https://konectar.dev/wordpress-mcp-server](https://konectar.dev/wordpress-mcp-server)
- **Documentation:** [https://konectar.dev/docs](https://konectar.dev/docs)
- **Official MCP Registry:** `io.github.jarshvader99/konectar-mcp`
- **Free WordPress Plugin Download:** [https://konectar.dev/download/konectar.zip](https://konectar.dev/download/konectar.zip)
- **Support:** [welcome@konectar.dev](mailto:welcome@konectar.dev)

---

## License

The stdio MCP bridge, tests, Dockerfile, and documentation in this repository are licensed under the [MIT License](./LICENSE). The Konectar WordPress plugin and Pro/Agency builds are governed by [konectar.dev/terms](https://konectar.dev/terms).
