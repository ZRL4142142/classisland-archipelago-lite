import { Body, Controller, Get, Patch, Post, Query } from '@nestjs/common';
import { IsBoolean, IsOptional, IsString } from 'class-validator';
import { SettingsService } from './settings.service';
import { SessionRegistry } from '../session/session-registry.service';
import { Roles } from '../../common/decorators/roles.decorator';

class UpdateSettingsDto {
  @IsOptional() @IsString() organizationName?: string;
  @IsOptional() @IsString() coreVersion?: string;
  @IsOptional() @IsBoolean() allowUnregisteredClients?: boolean;
  @IsOptional() @IsString() httpUrl?: string;
  @IsOptional() @IsString() grpcUrl?: string;
}

@Controller('settings')
export class SettingsController {
  constructor(
    private readonly settings: SettingsService,
    private readonly sessions: SessionRegistry,
  ) {}

  @Get()
  get(@Query('classIdentity') classIdentity?: string) {
    return this.settings.getSettingsDto(classIdentity ?? '');
  }

  @Get('preset')
  preset(@Query('classIdentity') classIdentity?: string) {
    return this.settings.getSettingsDto(classIdentity ?? '').then((s) => s.preset);
  }

  @Patch()
  @Roles('admin')
  async update(@Body() body: UpdateSettingsDto) {
    await this.settings.updateSettings(body);
    return this.settings.getSettingsDto();
  }

  @Post('server-key/regenerate')
  @Roles('admin')
  async regenerate() {
    this.sessions.dropAll('服务端密钥已重新生成');
    const info = await this.settings.regenerateServerKey();
    return info;
  }
}
