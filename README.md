# Konectar — WordPress Visual QA MCP Server

**Give Claude Code, Cursor, Antigravity, and any MCP client direct access to live WordPress visual QA pins, annotated screenshots, DOM selectors, console/network errors, and resolved PHP template/ACF/Gutenberg file paths.**

[![Website](https://img.shields.io/badge/Website-konectar.dev-2563eb)](https://konectar.dev)
[![Documentation](https://img.shields.io/badge/Docs-konectar.dev%2Fdocs-0f172a)](https://konectar.dev/docs)
[![MCP Protocol](https://img.shields.io/badge/MCP-2025--03--26-0ea5e9)](https://modelcontextprotocol.io)
[![Transport](https://img.shields.io/badge/Transport-Streamable%20HTTP-16a34a)](https://konectar.dev/docs#mcp)
[![License: MIT (Docs)](https://img.shields.io/badge/License-MIT-64748b)](./LICENSE)

---

## Overview

[Konectar](https://konectar.dev) is a WordPress visual QA and feedback overlay plugin with a **built-in Streamable HTTP Model Context Protocol (MCP) server** exposed at:

```text
POST https://your-site.com/wp-json/konectar/v1/mcp
```

Instead of translating vague client emails or static screenshots into code edits, reviewers drop pins directly on your live or staging WordPress site. Konectar captures the exact context for every pin, and your AI coding agent pulls it straight into your editor:

- **Annotated screenshot** delivered as a native MCP base64 image block
- **Exact CSS selector**, bounding rect, computed styles, and viewport dimensions
- **WordPress internals**: Post ID, active PHP template, Gutenberg block, ACF flexible layout, and resolved theme file path
- **Runtime telemetry**: captured browser console errors and failed network requests
- **Two-way QA threads**: reply to client feedback and mark pins resolved from your editor

> **Edition note:** This repository contains the public MCP server documentation, client configuration examples, and [Glama](https://glama.ai/mcp/servers) manifest. The Free edition of the WordPress plugin is available at [konectar.dev/download/konectar.zip](https://konectar.dev/download/konectar.zip). The built-in MCP server and WordPress context mappers are included in **Konectar Pro** and **Konectar Agency** (WordPress 6.2+, PHP 8.1+).

---

## Transport & Protocol

| Property | Value |
| --- | --- |
| **Endpoint** | `POST https://your-site.com/wp-json/konectar/v1/mcp` |
| **Transport** | Streamable HTTP (`JSON-RPC 2.0`) |
| **MCP Protocol Version** | `2025-03-26` |
| **Requirements** | WordPress `6.2+`, PHP `8.1+`, Konectar Pro or Agency |
| **Permalinks** | Any structure other than Plain |

---

## Authentication

Konectar supports two authentication methods on `/wp-json/konectar/v1/mcp`:

1. **Konectar MCP Bearer Token (Recommended)**
   - In WordPress Admin, open **Konectar → MCP Setup**.
   - Generate a bearer token (`knc_mcp_...`).
   - Send it as `Authorization: Bearer knc_mcp_YOUR_TOKEN` (or via the `X-Konectar-Token` header).

2. **WordPress Application Password**
   - Standard WordPress Application Password for any user with the `edit_posts` capability.

---

## Quick Setup

### Claude Code

```bash
claude mcp add --transport http konectar https://your-site.com/wp-json/konectar/v1/mcp \
  --header "Authorization: Bearer knc_mcp_YOUR_TOKEN"
```

### Cursor / Antigravity / Windsurf (`mcp.json`)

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

> **Tip:** Local and staging domains (`localhost`, `127.0.0.1`, `*.local`, `*.test`, `*.localhost`, `*.invalid`, `*.example`) never consume production license seats.

---

## Available MCP Tools

Konectar registers five tools tailored for WordPress visual QA workflows:

### `list_pins`

List visual QA pins left on the WordPress site, with optional filters and resolved theme file context.

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `status` | `string` | — | Filter by pin status: `open`, `in_progress`, or `resolved`. |
| `url` | `string` | — | Filter pins matching a specific page URL. |
| `post_id` | `integer` | — | Filter pins linked to a WordPress Post ID. |
| `priority` | `string` | — | Filter by priority: `low`, `normal`, `high`, or `critical`. |
| `limit` | `integer` | `25` | Maximum pins to return (`1`–`100`). |
| `offset` | `integer` | `0` | Pagination offset. |

Returns pin summaries including `id`, `title`, `description`, `status`, `priority`, `pin_type`, `page_url`, `post_id`, `template`, `resolved_file`, `gutenberg_block`, `acf_layout`, `figma_url`, `selector`, `screenshot_url`, `comment_count`, `author_name`, and `created_at`.

### `get_pin`

Retrieve full details for a single QA pin, including its annotated screenshot as a native MCP image content block.

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `pin_id` | `integer` | Yes | — | ID of the QA pin. |
| `include_screenshot` | `boolean` | No | `true` | Include the annotated screenshot as an MCP base64 image block. |

Returns structured JSON containing `selector`, `rect`, `computed_styles`, `viewport`, `wp_context` (Post ID, PHP template, Gutenberg block, ACF layout, resolved theme file), `console_logs`, `network_logs`, `comments`, and `screenshot_url` — plus the screenshot image block when available.

### `reply_pin`

Post an AI agent reply on a QA pin thread, optionally visible to the client on their review Magic Link.

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `pin_id` | `integer` | Yes | — | ID of the QA pin. |
| `message` | `string` | Yes | — | Reply message to post on the pin thread. |
| `visible_to_client` | `boolean` | No | `true` | Whether the client sees this reply on their review link. |

Triggers configured email or Slack/Discord/webhook notifications when enabled.

### `resolve_pin`

Update a QA pin's status (defaults to `resolved`) and optionally post a client-visible resolution note.

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `pin_id` | `integer` | Yes | — | ID of the QA pin. |
| `status` | `string` | No | `resolved` | New status: `open`, `in_progress`, or `resolved`. |
| `resolution_note` | `string` | No | — | Optional summary note posted to the pin thread (visible to client). |

### `get_site_context`

Return read-only WordPress environment metadata and open QA pin counts by URL. Takes no arguments.

Returns `site_name`, `site_url`, `wordpress_version`, `php_version`, `konectar_version`, `pro_active`, `active_theme` (stylesheet, name, version, parent), detected `builders` (Gutenberg/ACF/Elementor), and `pins` summary counts.

---

## Example AI Coding Workflow

1. **Triage open pins**
   > *"Call `list_pins` with `status: \"open\"` and `get_site_context`. Summarize which templates or blocks have high-priority issues."*
2. **Inspect full bug context & apply the fix**
   > *"Call `get_pin` on pin `#42`, inspect the screenshot, CSS selector, console errors, and resolved theme file path, then fix the root cause in my theme."*
3. **Close the loop with your client**
   > *"Call `resolve_pin` on pin `#42` with a brief client-friendly `resolution_note` explaining what changed."*

---

## Security & Architecture

- **Read-only for site content:** MCP tools cannot modify posts, pages, plugins, themes, or WordPress options — they are scoped strictly to QA pin inspection, replies, and status updates.
- **Explicit authentication required:** Every request to `/wp-json/konectar/v1/mcp` requires either a Konectar MCP bearer token or a WordPress Application Password with `edit_posts`.
- **Zero visitor impact:** The overlay script and telemetry buffer only load for authenticated reviewers or valid Magic Link sessions.
- **Signed license certificates:** Pro/Agency entitlements are verified with Ed25519-signed domain-bound certificates and a 7-day offline grace window.
- **Full documentation:** See [konectar.dev/docs](https://konectar.dev/docs) for caching bypass headers, HMAC-SHA256 webhook verification, and staging troubleshooting.

---

## Troubleshooting

- **404 on `/wp-json/konectar/v1/mcp`:** Flush permalinks under **Settings → Permalinks** (use any structure other than Plain).
- **401 Unauthorized on Basic Auth staging sites:** Ensure your web server forwards the `Authorization` header (`HTTP_AUTHORIZATION`) to PHP.
- **403 Pro Required:** Activate a Konectar Pro or Agency license key under **Konectar → Settings & License**.

---

## Links & Support

- **Website:** [https://konectar.dev](https://konectar.dev)
- **Documentation:** [https://konectar.dev/docs](https://konectar.dev/docs)
- **Changelog:** [https://konectar.dev/changelog](https://konectar.dev/changelog)
- **Free WordPress Plugin Download:** [https://konectar.dev/download/konectar.zip](https://konectar.dev/download/konectar.zip)
- **Contact & Support:** [welcome@konectar.dev](mailto:welcome@konectar.dev)

---

## License

The documentation and manifest files in this repository are licensed under the [MIT License](./LICENSE). The Konectar WordPress plugin and Pro/Agency builds are distributed under their own terms at [konectar.dev/terms](https://konectar.dev/terms).
