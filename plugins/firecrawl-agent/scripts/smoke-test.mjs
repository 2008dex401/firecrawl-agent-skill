#!/usr/bin/env node

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const serverPath = path.resolve(scriptDirectory, "..", "server", "index.mjs");

const child = spawn(process.execPath, [serverPath], {
  env: {
    ...process.env,
    FIRECRAWL_CLOUD: "off",
  },
  stdio: ["pipe", "pipe", "pipe"],
  windowsHide: true,
});

let nextId = 1;
let buffer = "";
let stderr = "";
const pending = new Map();

function failAll(error) {
  for (const { reject } of pending.values()) {
    reject(error);
  }
  pending.clear();
}

child.stdout.setEncoding("utf8");
child.stdout.on("data", (chunk) => {
  buffer += chunk;
  while (buffer.includes("\n")) {
    const newlineIndex = buffer.indexOf("\n");
    const line = buffer.slice(0, newlineIndex).trim();
    buffer = buffer.slice(newlineIndex + 1);
    if (!line) {
      continue;
    }

    let message;
    try {
      message = JSON.parse(line);
    } catch (error) {
      failAll(new Error(`Server wrote invalid JSON: ${line}`));
      continue;
    }

    if (Object.prototype.hasOwnProperty.call(message, "id")) {
      const waiter = pending.get(message.id);
      if (waiter) {
        pending.delete(message.id);
        if (message.error) {
          waiter.reject(new Error(message.error.message));
        } else {
          waiter.resolve(message.result);
        }
      }
    }
  }
});

child.stderr.setEncoding("utf8");
child.stderr.on("data", (chunk) => {
  stderr += chunk;
});

child.on("exit", (code, signal) => {
  if (pending.size > 0) {
    failAll(
      new Error(
        `MCP server exited before replying (code=${code}, signal=${signal}). ${stderr}`,
      ),
    );
  }
});

function request(method, params) {
  const id = nextId;
  nextId += 1;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    child.stdin.write(
      `${JSON.stringify({
        jsonrpc: "2.0",
        id,
        method,
        params,
      })}\n`,
    );
  });
}

function notify(method, params) {
  child.stdin.write(
    `${JSON.stringify({
      jsonrpc: "2.0",
      method,
      params,
    })}\n`,
  );
}

try {
  const initialized = await request("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: {
      name: "firecrawl-agent-smoke-test",
      version: "0.1.0",
    },
  });
  assert.equal(initialized.serverInfo.name, "firecrawl-local-agent");
  assert.match(initialized.instructions, /proactively/i);

  notify("notifications/initialized", {});

  const listed = await request("tools/list", {});
  const toolNames = listed.tools.map((tool) => tool.name).sort();
  assert.deepEqual(toolNames, [
    "firecrawl_crawl",
    "firecrawl_map",
    "firecrawl_scrape",
  ]);

  const called = await request("tools/call", {
    name: "firecrawl_scrape",
    arguments: {
      urls: ["https://example.com"],
      formats: ["markdown"],
      public_only: true,
    },
  });
  assert.equal(called.isError, false);

  const payload =
    called.structuredContent ??
    JSON.parse(called.content.find((item) => item.type === "text").text);
  assert.equal(payload.tool, "firecrawl_scrape");
  assert.equal(payload.result.success, true);
  assert.match(payload.result.data.markdown, /Example Domain|documentation examples/i);

  const mapped = await request("tools/call", {
    name: "firecrawl_map",
    arguments: {
      url: "https://example.com",
      limit: 5,
      public_only: true,
    },
  });
  assert.equal(mapped.isError, false);
  const mappedPayload =
    mapped.structuredContent ??
    JSON.parse(mapped.content.find((item) => item.type === "text").text);
  assert.equal(mappedPayload.tool, "firecrawl_map");

  const crawled = await request("tools/call", {
    name: "firecrawl_crawl",
    arguments: {
      url: "https://example.com",
      limit: 1,
      public_only: true,
    },
  });
  assert.equal(crawled.isError, false);
  const crawledPayload =
    crawled.structuredContent ??
    JSON.parse(crawled.content.find((item) => item.type === "text").text);
  assert.equal(crawledPayload.tool, "firecrawl_crawl");
  assert.ok(crawledPayload.page_count >= 1);

  console.log(
    JSON.stringify(
      {
        status: "ok",
        server: initialized.serverInfo,
        tools: toolNames,
        scrape_source: payload.result.data.metadata?.engine ?? "unknown",
        crawl_pages: crawledPayload.page_count,
      },
      null,
      2,
    ),
  );
} finally {
  child.stdin.end();
  setTimeout(() => {
    if (!child.killed) {
      child.kill();
    }
  }, 1000).unref();
}
