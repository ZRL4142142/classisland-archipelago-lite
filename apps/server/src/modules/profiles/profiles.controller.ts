import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { Allow, IsBoolean, IsIn, IsOptional, IsString } from 'class-validator';
import type { CiProfile, ScopeType } from '@archipelago/shared';
import { ProfilesService, type ClassPlanInput, type ProfileKind, type SubjectInput, type TimeLayoutInput } from './profiles.service';
import { Roles } from '../../common/decorators/roles.decorator';

const KINDS: ProfileKind[] = ['subjects', 'timelayouts', 'classplans'];

class ScopeQuery {
  @IsOptional() @IsIn(['global', 'group', 'instance']) scopeType?: ScopeType;
  @IsOptional() @IsString() scopeId?: string;
  @IsOptional() @IsString() search?: string;
}

class ImportDto {
  @IsIn(KINDS) kind!: ProfileKind;
  // 原始档案 JSON：需要 @Allow() 才能通过 whitelist
  @Allow() profile!: CiProfile;
  @IsOptional() @IsIn(['global', 'group', 'instance']) scopeType?: ScopeType;
  @IsOptional() @IsString() scopeId?: string | null;
  @IsOptional() @IsBoolean() replace?: boolean;
}

@Controller('profiles')
export class ProfilesController {
  constructor(private readonly profiles: ProfilesService) {}

  /* ---------- 科目 ---------- */

  @Get('subjects')
  listSubjects(@Query() query: ScopeQuery) {
    return this.profiles.listSubjects(query);
  }

  @Post('subjects')
  @Roles('admin', 'teacher')
  createSubject(@Body() body: SubjectInput) {
    return this.profiles.createSubject(body);
  }

  @Patch('subjects/:id')
  @Roles('admin', 'teacher')
  updateSubject(@Param('id') id: string, @Body() body: Partial<SubjectInput>) {
    return this.profiles.updateSubject(id, body);
  }

  @Delete('subjects/:id')
  @Roles('admin', 'teacher')
  async removeSubject(@Param('id') id: string) {
    await this.profiles.removeSubject(id);
    return { success: true };
  }

  /* ---------- 时间表 ---------- */

  @Get('timelayouts')
  listTimeLayouts(@Query() query: ScopeQuery) {
    return this.profiles.listTimeLayouts(query);
  }

  @Post('timelayouts')
  @Roles('admin', 'teacher')
  createTimeLayout(@Body() body: TimeLayoutInput) {
    return this.profiles.createTimeLayout(body);
  }

  @Patch('timelayouts/:id')
  @Roles('admin', 'teacher')
  updateTimeLayout(@Param('id') id: string, @Body() body: Partial<TimeLayoutInput>) {
    return this.profiles.updateTimeLayout(id, body);
  }

  @Delete('timelayouts/:id')
  @Roles('admin', 'teacher')
  async removeTimeLayout(@Param('id') id: string) {
    await this.profiles.removeTimeLayout(id);
    return { success: true };
  }

  /* ---------- 课表 ---------- */

  @Get('classplans')
  listClassPlans(@Query() query: ScopeQuery) {
    return this.profiles.listClassPlans(query);
  }

  @Post('classplans')
  @Roles('admin', 'teacher')
  createClassPlan(@Body() body: ClassPlanInput) {
    return this.profiles.createClassPlan(body);
  }

  @Patch('classplans/:id')
  @Roles('admin', 'teacher')
  updateClassPlan(@Param('id') id: string, @Body() body: Partial<ClassPlanInput>) {
    return this.profiles.updateClassPlan(id, body);
  }

  @Delete('classplans/:id')
  @Roles('admin', 'teacher')
  async removeClassPlan(@Param('id') id: string) {
    await this.profiles.removeClassPlan(id);
    return { success: true };
  }

  /* ---------- 导入 / 导出 / 预览 ---------- */

  @Post('import')
  @Roles('admin', 'teacher')
  import(@Body() body: ImportDto) {
    return this.profiles.importProfile(body.kind, body.profile, body.scopeType ?? 'global', body.scopeId ?? null, body.replace ?? false);
  }

  @Get('export')
  export(@Query('kind') kind: ProfileKind, @Query('ids') ids?: string) {
    const parsed = ids ? ids.split(',').map((s) => s.trim()).filter(Boolean) : undefined;
    return this.profiles.exportProfile(KINDS.includes(kind) ? kind : 'subjects', parsed);
  }

  @Get('preview')
  preview(@Query('instanceId') instanceId: string, @Query('kind') kind: ProfileKind) {
    return this.profiles.previewForInstance(Number(instanceId), KINDS.includes(kind) ? kind : 'subjects');
  }
}
