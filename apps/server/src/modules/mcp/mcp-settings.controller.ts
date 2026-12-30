import { Controller, Get, Post } from '@nestjs/common';
import { MCP_ENDPOINT_PATH, type McpInfoDto } from '@archipelago/shared';
import { Roles } from '../../common/decorators/roles.decorator';
import { SettingsService } from '../settings/settings.service';
import { McpToolsService } from './mcp-tools.service';

/** 管理后台：MCP 接入信息（仅管理员可见，包含长期访问令牌） */
@Controller('settings/mcp')
@Roles('admin')
export class McpSettingsController {
  constructor(
    private readonly settings: SettingsService,
    private readonly tools: McpToolsService,
  ) {}

  @Get()
  info(): Promise<McpInfoDto> {
    return this.buildInfo();
  }

  @Post('regenerate')
  async regenerate(): Promise<McpInfoDto> {
    await this.settings.regenerateMcpApiKey();
    return this.buildInfo();
  }

  private async buildInfo(): Promise<McpInfoDto> {
    const base = await this.settings.getHttpUrl();
    const url = `${base}${MCP_ENDPOINT_PATH}`;
    const apiKey = await this.settings.getMcpApiKey();
    const toolNames = this.tools.toolNames;
    const configSnippets = {
      http: JSON.stringify(
        {
          mcpServers: {
            'classisland-archipelago': {
              type: 'http',
              url,
              headers: { Authorization: `Bearer ${apiKey}` },
            },
          },
        },
        null,
        2,
      ),
      stdio: JSON.stringify(
        {
          mcpServers: {
            'classisland-archipelago': {
              command: 'npx',
              args: ['tsx', 'apps/server/tools/mcp-stdio.ts'],
              env: { MCP_URL: url, MCP_TOKEN: apiKey },
            },
          },
        },
        null,
        2,
      ),
    };
    return { url, transport: 'streamable-http', apiKey, tools: toolNames, configSnippets };
  }
}
