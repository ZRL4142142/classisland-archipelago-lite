import { Controller, Delete, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsInt, IsOptional } from 'class-validator';
import { UploadsService } from './uploads.service';
import { PaginationQuery } from '../../common/dto/pagination.dto';
import { Roles } from '../../common/decorators/roles.decorator';

class UploadQuery extends PaginationQuery {
  @IsOptional() @Type(() => Number) @IsInt() instanceId?: number;
  @IsOptional() @Type(() => Number) @IsInt() configType?: number;
}

@Controller('uploads')
export class UploadsController {
  constructor(private readonly uploads: UploadsService) {}

  @Get()
  list(@Query() query: UploadQuery) {
    return this.uploads.list(query);
  }

  @Get(':id')
  detail(@Param('id', ParseIntPipe) id: number) {
    return this.uploads.detail(id);
  }

  @Delete(':id')
  @Roles('admin', 'teacher')
  async remove(@Param('id', ParseIntPipe) id: number) {
    await this.uploads.remove(id);
    return { success: true };
  }
}
