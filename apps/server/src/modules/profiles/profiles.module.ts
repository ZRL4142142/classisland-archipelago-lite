import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  ClassPlanClassEntity,
  ClassPlanEntity,
  InstanceEntity,
  SubjectEntity,
  TimeLayoutEntity,
  TimeLayoutItemEntity,
} from '../../database/entities';
import { ProfilesService } from './profiles.service';
import { ProfilesExcelService } from './profiles-excel.service';
import { ProfilesController } from './profiles.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      SubjectEntity,
      TimeLayoutEntity,
      TimeLayoutItemEntity,
      ClassPlanEntity,
      ClassPlanClassEntity,
      InstanceEntity,
    ]),
  ],
  controllers: [ProfilesController],
  providers: [ProfilesService, ProfilesExcelService],
  exports: [ProfilesService],
})
export class ProfilesModule {}
