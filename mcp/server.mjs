#!/usr/bin/env node
import { executeTool, TOOL_DEFINITIONS } from './tools.mjs';

const SERVER_INFO = {
  name: 'source-hub',
  version: '1.0.0'
};

const PROTOCOL_VERSION = '2024-11-05';

let buffer = Buffer.alloc(0);
let rpcQueue = Promise.resolve();

function enqueueRpc(msg, framing) {
  rpcQueue = rpcQueue.then(() => handleRpc(msg, framing)).catch(() => {});
}

function writeMessage(payload, framing) {
  const json = JSON.stringify(payload);
  if (framing === 'ndjson') {
    process.stdout.write(json + '\n');
  } else {
    const byteLen = Buffer.byteLength(json, 'utf8');
    process.stdout.write(`Content-Length: ${byteLen}\r\n\r\n${json}`);
  }
}

async function handleRpc(msg, framing) {
  if (!msg || typeof msg !== 'object') return;
  const { id, method, params } = msg;

  // Notifications without an id do not produce a response
  if (method === 'notifications/initialized' || (id === undefined && method?.startsWith('notifications/'))) {
    return;
  }

  try {
    switch (method) {
      case 'initialize': {
        writeMessage(
          {
            jsonrpc: '2.0',
            id,
            result: {
              protocolVersion: params?.protocolVersion || PROTOCOL_VERSION,
              capabilities: {
                tools: { listChanged: false }
              },
              serverInfo: SERVER_INFO
            }
          },
          framing
        );
        return;
      }

      case 'ping': {
        writeMessage({ jsonrpc: '2.0', id, result: {} }, framing);
        return;
      }

      case 'tools/list': {
        writeMessage(
          {
            jsonrpc: '2.0',
            id,
            result: {
              tools: TOOL_DEFINITIONS
            }
          },
          framing
        );
        return;
      }

      case 'tools/call': {
        const toolName = params?.name;
        const toolArgs = params?.arguments || {};
        if (!toolName || typeof toolName !== 'string') {
          writeMessage(
            {
              jsonrpc: '2.0',
              id,
              error: { code: -32602, message: 'Invalid params: missing tool name' }
            },
            framing
          );
          return;
        }
        const result = await executeTool(toolName, toolArgs);
        writeMessage({ jsonrpc: '2.0', id, result }, framing);
        return;
      }

      default: {
        if (id !== undefined) {
          writeMessage(
            {
              jsonrpc: '2.0',
              id,
              error: { code: -32601, message: `Method not found: ${method}` }
            },
            framing
          );
        }
      }
    }
  } catch (err) {
    if (id !== undefined) {
      writeMessage(
        {
          jsonrpc: '2.0',
          id,
          error: {
            code: -32603,
            message: err instanceof Error ? err.message : String(err)
          }
        },
        framing
      );
    }
  }
}

function drainBuffer() {
  while (buffer.length > 0) {
    // Trim leading blank newlines/carriage returns
    let start = 0;
    while (start < buffer.length && (buffer[start] === 0x0a || buffer[start] === 0x0d)) {
      start += 1;
    }
    if (start > 0) buffer = buffer.subarray(start);
    if (buffer.length === 0) return;

    // NDJSON framing starts with '{'
    if (buffer[0] === 0x7b) {
      const nlIdx = buffer.indexOf(0x0a);
      if (nlIdx === -1) return;
      const line = buffer.subarray(0, nlIdx).toString('utf8').trim();
      buffer = buffer.subarray(nlIdx + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        enqueueRpc(msg, 'ndjson');
      } catch (err) {
        writeMessage(
          {
            jsonrpc: '2.0',
            id: null,
            error: { code: -32700, message: `Parse error: ${err instanceof Error ? err.message : String(err)}` }
          },
          'ndjson'
        );
      }
      continue;
    }

    // Content-Length LSP/MCP framing
    const sepCRLF = buffer.indexOf('\r\n\r\n');
    const sepLF = buffer.indexOf('\n\n');
    let headerEnd = -1;
    let sepLen = 0;
    if (sepCRLF !== -1 && (sepLF === -1 || sepCRLF < sepLF)) {
      headerEnd = sepCRLF;
      sepLen = 4;
    } else if (sepLF !== -1) {
      headerEnd = sepLF;
      sepLen = 2;
    }
    if (headerEnd === -1) return;

    const headerText = buffer.subarray(0, headerEnd).toString('utf8');
    const lenMatch = headerText.match(/Content-Length:\s*(\d+)/i);
    if (!lenMatch) {
      // Discard malformed header line to recover cleanly
      buffer = buffer.subarray(headerEnd + sepLen);
      continue;
    }
    const contentLength = Number(lenMatch[1]);
    const bodyStart = headerEnd + sepLen;
    if (buffer.length < bodyStart + contentLength) return;

    const bodyStr = buffer.subarray(bodyStart, bodyStart + contentLength).toString('utf8');
    buffer = buffer.subarray(bodyStart + contentLength);

    try {
      const msg = JSON.parse(bodyStr);
      enqueueRpc(msg, 'content-length');
    } catch (err) {
      writeMessage(
        {
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: `Parse error: ${err instanceof Error ? err.message : String(err)}` }
        },
        'content-length'
      );
    }
  }
}

process.stdin.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  drainBuffer();
});

process.stdin.on('error', () => {
  process.exit(0);
});
