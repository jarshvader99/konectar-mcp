import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const entry = path.resolve(__dirname, '../dist/index.js');

function startServer(env) {
  const child = spawn(process.execPath, [entry], {
    env: { PATH: process.env.PATH ?? '', ...env },
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let stderr = '';
  let buffer = '';
  const pending = new Map();

  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString('utf8');
  });

  child.stdout.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    let idx;
    while ((idx = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      const handler = pending.get(msg.id);
      if (handler) {
        pending.delete(msg.id);
        handler(msg);
      }
    }
  });

  function send(payload) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(payload.id);
        reject(new Error(`Timed out waiting for response to ${payload.method}. stderr=${stderr}`));
      }, 5000);

      pending.set(payload.id, (msg) => {
        clearTimeout(timer);
        resolve(msg);
      });

      child.stdin.write(`${JSON.stringify(payload)}\n`);
    });
  }

  function notify(payload) {
    child.stdin.write(`${JSON.stringify(payload)}\n`);
  }

  function stop() {
    child.kill('SIGTERM');
  }

  return { send, notify, stop, getStderr: () => stderr };
}

async function testUnconfiguredBoot() {
  const srv = startServer({});
  try {
    const init = await srv.send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'smoke-test', version: '1.0.0' },
      },
    });
    assert.equal(init.result.serverInfo.name, 'konectar-mcp');
    srv.notify({ jsonrpc: '2.0', method: 'notifications/initialized' });

    const list = await srv.send({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/list',
      params: {},
    });
    const names = list.result.tools.map((t) => t.name).sort();
    assert.deepEqual(names, ['get_pin', 'get_site_context', 'list_pins', 'reply_pin', 'resolve_pin']);

    const call = await srv.send({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'get_site_context', arguments: {} },
    });
    assert.equal(call.result.isError, true);
    assert.match(call.result.content[0].text, /KONECTAR_SITE_URL/);
    console.log('PASS: unconfigured boot, tools/list (5 tools), graceful config error');
  } finally {
    srv.stop();
  }
}

async function testMockWordPressForwarding() {
  const captured = [];
  const mock = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      captured.push({
        url: req.url,
        auth: req.headers.authorization,
        body: JSON.parse(body),
      });
      res.writeHead(200, { 'Content-Type': 'application/json', 'Mcp-Session-Id': 'sess-123' });
      res.end(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          result: {
            content: [
              { type: 'text', text: JSON.stringify({ id: 42, status: 'open' }) },
              { type: 'image', data: 'iVBORw0KGgo=', mimeType: 'image/png' },
            ],
          },
        })
      );
    });
  });

  await new Promise((resolve) => mock.listen(0, '127.0.0.1', resolve));
  const addr = mock.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const srv = startServer({
    KONECTAR_SITE_URL: baseUrl,
    KONECTAR_MCP_TOKEN: 'knc_mcp_test',
  });

  try {
    await srv.send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'smoke-test', version: '1.0.0' },
      },
    });
    srv.notify({ jsonrpc: '2.0', method: 'notifications/initialized' });

    const call = await srv.send({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'get_pin', arguments: { pin_id: 42 } },
    });

    assert.equal(captured.length, 1);
    assert.equal(captured[0].url, '/wp-json/konectar/v1/mcp');
    assert.equal(captured[0].auth, 'Bearer knc_mcp_test');
    assert.equal(captured[0].body.method, 'tools/call');
    assert.equal(captured[0].body.params.name, 'get_pin');
    assert.deepEqual(captured[0].body.params.arguments, { pin_id: 42 });

    assert.equal(call.result.isError, undefined);
    assert.equal(call.result.content.length, 2);
    assert.equal(call.result.content[0].type, 'text');
    assert.equal(call.result.content[1].type, 'image');
    assert.equal(call.result.content[1].data, 'iVBORw0KGgo=');
    console.log('PASS: mock WordPress forwarding + bearer auth + native image block');
  } finally {
    srv.stop();
    mock.close();
  }
}

await testUnconfiguredBoot();
await testMockWordPressForwarding();
