import { Module } from '@nestjs/common';
import { GrpcServerService } from './grpc-server.service';
import { GrpcHandlersService } from './grpc-handlers.service';
import { SettingsModule } from '../settings/settings.module';
import { InstancesModule } from '../instances/instances.module';
import { AuditsModule } from '../audits/audits.module';
import { UploadsModule } from '../uploads/uploads.module';

@Module({
  imports: [SettingsModule, InstancesModule, AuditsModule, UploadsModule],
  providers: [GrpcHandlersService, GrpcServerService],
  exports: [GrpcHandlersService],
})
export class GrpcModule {}
