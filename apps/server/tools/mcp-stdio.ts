/**
 * MCP stdio 桥接：把只支持 stdio 的 MCP 客户端转发到集控平台的 Streamable HTTP MCP 端点。
 *
 * 适用于 Claude Desktop / Cursor 等只能启动本地进程的客户端。
 *
 * 用法：
 *   MCP_URL=http://127.0.0.1:50050/api/v1/mcp MCP_TOKEN=cimcp_xxx npx tsx apps/server/tools/mcp-stdio.ts
 *   或：npx tsx apps/server/tools/mcp-stdio.ts --url <url> --token <token>
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';

function arg(name: string, fallback: string): string {
  const index = process.argv.indexOf('--' + name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const MCP_URL = process.env.MCP_URL ?? arg('url', 'http://127.0.0.1:50050/api/v1/mcp');
const MCP_TOKEN = process.env.MCP_TOKEN ?? arg('token', '');

async function main(): Promise<void> {
  if (!MCP_TOKEN) {
    console.error('[mcp-stdio] 缺少访问令牌：请通过环境变量 MCP_TOKEN 或 --token 提供（设置 → MCP 接入 中可获取）');
    process.exit(1);
  }

  const client = new Client({ name: 'classisland-archipelago-stdio-bridge', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
    requestInit: { headers: { Authorization: `Bearer ${MCP_TOKEN}` } },
  });
  await client.connect(transport);

  const server = new Server({ name: 'classisland-archipelago', version: '1.0.0' }, { capabilities: { tools: {} } });

  server.setRequestHandler(ListToolsRequestSchema, async () => {
    const result = await client.listTools();
    return { tools: result.tools };
  });

  server.setRequestHandler(CallToolRequestSchema, async request => {
    return client.callTool({ name: request.params.name, arguments: request.params.arguments ?? {} });
  });

  await server.connect(new StdioServerTransport());
  console.error(`[mcp-stdio] 已桥接到 ${MCP_URL}`);
}

main().catch(error => {
  console.error('[mcp-stdio] 启动失败：', error);
  process.exit(1);
});
