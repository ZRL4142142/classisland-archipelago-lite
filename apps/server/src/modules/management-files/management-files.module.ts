import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { InstanceEntity } from '../../database/entities';
import { ManagementFilesService } from './management-files.service';
import { ClientFilesController, ManagementFilesController } from './management-files.controller';
import { SettingsModule } from '../settings/settings.module';

@Module({
  imports: [TypeOrmModule.forFeature([InstanceEntity]), SettingsModule],
  controllers: [ManagementFilesController, ClientFilesController],
  providers: [ManagementFilesService],
  exports: [ManagementFilesService],
})
export class ManagementFilesModule {}
