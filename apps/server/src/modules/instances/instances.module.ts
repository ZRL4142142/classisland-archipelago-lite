import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { InstanceEntity, InstanceGroupEntity } from '../../database/entities';
import { InstancesService } from './instances.service';
import { InstancesController } from './instances.controller';
import { SettingsModule } from '../settings/settings.module';
import { AuditsModule } from '../audits/audits.module';
import { UploadsModule } from '../uploads/uploads.module';
import { CommandsModule } from '../commands/commands.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([InstanceEntity, InstanceGroupEntity]),
    SettingsModule,
    AuditsModule,
    UploadsModule,
    CommandsModule,
  ],
  controllers: [InstancesController],
  providers: [InstancesService],
  exports: [InstancesService],
})
export class InstancesModule {}
