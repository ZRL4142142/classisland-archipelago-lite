import { Module } from '@nestjs/common';
import { DashboardService } from './dashboard.service';
import { DashboardController } from './dashboard.controller';
import { InstancesModule } from '../instances/instances.module';
import { CommandsModule } from '../commands/commands.module';
import { AuditsModule } from '../audits/audits.module';
import { UploadsModule } from '../uploads/uploads.module';
import { SettingsModule } from '../settings/settings.module';

@Module({
  imports: [InstancesModule, CommandsModule, AuditsModule, UploadsModule, SettingsModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
