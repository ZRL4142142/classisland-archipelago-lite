import { All, Controller, Logger, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { Public } from '../../common/decorators/roles.decorator';
import { McpAuthService } from './mcp-auth.service';
import { McpToolsService } from './mcp-tools.service';

/**
 * 面向 AI 的 MCP 服务器端点：POST /api/v1/mcp（Streamable HTTP，无状态模式）。
 * 每次请求独立创建 McpServer + 传输层，无需维护会话状态，客户端只需带上令牌即可。
 */
@Controller('mcp')
export class McpController {
  private readonly logger = new Logger(McpController.name);

  constructor(
    private readonly auth: McpAuthService,
    private readonly tools: McpToolsService,
  ) {}

  @Public()
  @All()
  async handle(@Req() req: Request, @Res() res: Response): Promise<void> {
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    const identity = await this.auth.resolve(req);
    if (!identity) {
      res.status(401).json({
        error: 'unauthorized',
        message: '缺少或无效的 MCP 令牌：请在 Authorization: Bearer <token> 中提供 MCP API Key（设置 → MCP 接入）或登录 JWT',
      });
      return;
    }

    if (req.method !== 'POST') {
      res.status(405).json({
        error: 'method_not_allowed',
        message: '本 MCP 服务器为无状态模式，仅支持 POST（Streamable HTTP）',
      });
      return;
    }

    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    const server = this.tools.buildServer(identity);

    res.on('close', () => {
      void transport.close().catch(() => undefined);
      void server.close().catch(() => undefined);
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`MCP 请求处理失败：${message}`);
      if (!res.headersSent) {
        res.status(500).json({ error: 'internal_error', message });
      }
    }
  }
}
