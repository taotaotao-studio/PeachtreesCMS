#!/usr/bin/env node
import http from 'node:http'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { loadConfig } from './config.js'
import { PeachtreesClient } from './client.js'
import { createPeachtreesMcpServer } from './server.js'

async function startStdio(client: PeachtreesClient): Promise<void> {
  const server = createPeachtreesMcpServer(client)
  const transport = new StdioServerTransport()
  await server.connect(transport)
  console.error('[peachtrees-mcp] Connected over stdio transport')
}

async function startHttp(client: PeachtreesClient, host: string, port: number): Promise<void> {
  const httpServer = http.createServer(async (req, res) => {
    const urlPath = (req.url || '/').split('?')[0]

    if (urlPath === '/health' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, service: 'peachtrees-mcp', transport: 'streamable-http' }))
      return
    }

    if (urlPath !== '/mcp') {
      res.writeHead(404, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'Not Found. Use POST /mcp for MCP JSON-RPC requests.' }))
      return
    }

    if (req.method !== 'POST') {
      res.writeHead(405, { 'Content-Type': 'application/json' })
      res.end(
        JSON.stringify({
          jsonrpc: '2.0',
          error: { code: -32000, message: 'Method not allowed. Stateless MCP server accepts POST /mcp.' },
          id: null,
        })
      )
      return
    }

    const chunks: Buffer[] = []
    for await (const chunk of req) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
    }

    let parsedBody: unknown
    try {
      const raw = Buffer.concat(chunks).toString('utf8')
      parsedBody = raw ? JSON.parse(raw) : undefined
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' })
      res.end(
        JSON.stringify({
          jsonrpc: '2.0',
          error: { code: -32700, message: 'Parse error: invalid JSON body' },
          id: null,
        })
      )
      return
    }

    // Stateless pattern: fresh McpServer + StreamableHTTPServerTransport per request
    const server = createPeachtreesMcpServer(client)
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    })

    res.on('close', () => {
      transport.close().catch(() => {})
      server.close().catch(() => {})
    })

    try {
      await server.connect(transport)
      await transport.handleRequest(req, res, parsedBody)
    } catch (err) {
      console.error('[peachtrees-mcp] HTTP request error:', err)
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            jsonrpc: '2.0',
            error: { code: -32603, message: 'Internal server error' },
            id: null,
          })
        )
      }
    }
  })

  httpServer.listen(port, host, () => {
    console.error(`[peachtrees-mcp] Streamable HTTP server listening at http://${host}:${port}/mcp`)
  })
}

async function main(): Promise<void> {
  const config = loadConfig()
  const client = new PeachtreesClient(config)

  if (config.transport === 'http') {
    await startHttp(client, config.httpHost, config.httpPort)
  } else {
    await startStdio(client)
  }
}

main().catch((err) => {
  console.error('[peachtrees-mcp] Fatal startup error:', err)
  process.exit(1)
})
