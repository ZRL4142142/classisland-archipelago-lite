import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { Allow, IsBoolean, IsInt, IsOptional, IsString } from 'class-validator';
import { Type } from 'class-transformer';
import { DATA_SOURCE_KINDS, type DataSourceKind } from '@archipelago/shared';
import { ManagementFilesService, type ManifestSourceConfig } from './management-files.service';
import { Public, Roles } from '../../common/decorators/roles.decorator';

class SourcePatchDto implements Partial<ManifestSourceConfig> {
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @IsString() path?: string;
}

class UpdateTemplateDto {
  @IsOptional() @IsInt() serverKind?: number;
  @IsOptional() sources?: Partial<Record<DataSourceKind, SourcePatchDto>>;
}

class SaveFileDto {
  // 自由格式 JSON：必须显式 @Allow()，否则全局 ValidationPipe 的 whitelist 会把它剔除
  @Allow() content!: unknown;
}

/** 既接受驼峰 kind（defaultSettings），也接受清单模板里配置的路径段（default-settings） */
async function resolveKind(files: ManagementFilesService, slug: string): Promise<DataSourceKind> {
  const normalized = slug.replace(/^\/+/, '');
  if (DATA_SOURCE_KINDS.includes(normalized as DataSourceKind)) return normalized as DataSourceKind;
  const template = await files.getTemplate();
  const matched = DATA_SOURCE_KINDS.find((kind) => template.sources[kind].path === normalized);
  if (matched) return matched;
  throw new NotFoundException(`未知的数据源：${slug}`);
}

/** 管理后台：集控文件配置 */
@Controller('management-files')
export class ManagementFilesController {
  constructor(private readonly files: ManagementFilesService) {}

  @Get('template')
  getTemplate() {
    return this.files.getTemplate();
  }

  @Patch('template')
  @Roles('admin', 'teacher')
  updateTemplate(@Body() body: UpdateTemplateDto) {
    return this.files.updateTemplate(body as any);
  }

  @Get('instances/:id')
  describe(@Param('id', ParseIntPipe) id: number) {
    return this.files.describeInstance(id);
  }

  @Put('instances/:id/:kind')
  @Roles('admin', 'teacher')
  async save(@Param('id', ParseIntPipe) id: number, @Param('kind') kind: string, @Body() body: SaveFileDto) {
    return this.files.saveOverride(id, await resolveKind(this.files, kind), body.content);
  }

  @Delete('instances/:id/:kind')
  @Roles('admin', 'teacher')
  async reset(@Param('id', ParseIntPipe) id: number, @Param('kind') kind: string) {
    return this.files.removeOverride(id, await resolveKind(this.files, kind));
  }

  @Get('instances/:id/:kind/download')
  async download(
    @Param('id', ParseIntPipe) id: number,
    @Param('kind') kind: string,
    @Res() res: Response,
  ): Promise<void> {
    const parsed = await resolveKind(this.files, kind);
    const described = await this.files.describeInstance(id);
    const file = described.files.find((f) => f.kind === parsed);
    if (!file) throw new NotFoundException('文件不存在');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${described.instance.cuid}-${parsed}.json"`);
    res.send(file.raw);
  }

  @Post('instances/:id/push')
  @Roles('admin', 'teacher')
  push(@Param('id', ParseIntPipe) id: number) {
    return this.files.pushUpdate(id);
  }
}

/** 客户端接口：ClassIsland 实例拉取清单与数据文件 */
@Controller('client/:cuid')
@Public()
export class ClientFilesController {
  constructor(private readonly files: ManagementFilesService) {}

  @Get('manifest')
  async manifest(@Param('cuid') cuid: string) {
    const instance = await this.files.findInstanceByCuid(cuid);
    return this.files.buildManifest(instance);
  }

  @Get(':kind')
  async file(@Param('cuid') cuid: string, @Param('kind') kind: string) {
    const instance = await this.files.findInstanceByCuid(cuid);
    const file = await this.files.buildFile(instance, await resolveKind(this.files, kind));
    return file.content;
  }
}
