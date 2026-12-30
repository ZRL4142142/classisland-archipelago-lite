import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  ClassPlanEntity,
  DistributionSetEntity,
  InstanceEntity,
  InstanceFileOverrideEntity,
  SubjectEntity,
  TimeLayoutEntity,
} from '../../database/entities';
import { ResolutionService } from './resolution.service';

@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([
      InstanceEntity,
      SubjectEntity,
      TimeLayoutEntity,
      ClassPlanEntity,
      DistributionSetEntity,
      InstanceFileOverrideEntity,
    ]),
  ],
  providers: [ResolutionService],
  exports: [ResolutionService],
})
export class ResolutionModule {}
