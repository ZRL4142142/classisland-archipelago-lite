import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { TypeOrmModule, type TypeOrmModuleOptions } from '@nestjs/typeorm';
import * as fs from 'fs';
import * as path from 'path';
import { ConfigModule } from './config/config.module';
import { AppConfigService } from './config/app-config.service';
import {
  AppSettingEntity,
  AuditLogEntity,
  ClassPlanClassEntity,
  ClassPlanEntity,
  CommandEntity,
  CommandResultEntity,
  ConfigUploadEntity,
  DistributionSetEntity,
  InstanceEntity,
  InstanceFileOverrideEntity,
  InstanceGroupEntity,
  InstanceVersionEntity,
  OperationLogEntity,
  InvitationEntity,
  ApiKeyEntity,
  SubjectEntity,
  TimeLayoutEntity,
  TimeLayoutItemEntity,
  UserEntity,
} from './database/entities';
import { SeedModule } from './database/seed.module';
import { SessionModule } from './modules/session/session.module';
import { PushModule } from './modules/push/push.module';
import { VersionsModule } from './modules/versions/versions.module';
import { ResolutionModule } from './modules/resolution/resolution.module';
import { EventsModule } from './modules/events/events.module';
import { SettingsModule } from './modules/settings/settings.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { InstancesModule } from './modules/instances/instances.module';
import { ProfilesModule } from './modules/profiles/profiles.module';
import { DistributionModule } from './modules/distribution/distribution.module';
import { CommandsModule } from './modules/commands/commands.module';
import { AuditsModule } from './modules/audits/audits.module';
import { UploadsModule } from './modules/uploads/uploads.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { ManagementFilesModule } from './modules/management-files/management-files.module';
import { McpModule } from './modules/mcp/mcp.module';
import { OperationLogsModule } from './modules/operation-logs/operation-logs.module';
import { OperationLogsInterceptor } from './modules/operation-logs/operation-logs.interceptor';
import { GatewayModule } from './modules/gateway/gateway.module';
import { ApiKeysModule } from './modules/api-keys/api-keys.module';
import { InvitationsModule } from './modules/invitations/invitations.module';
import { GrpcModule } from './modules/grpc/grpc.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';

const ENTITIES = [
  UserEntity,
  InstanceGroupEntity,
  InstanceEntity,
  InstanceVersionEntity,
  InstanceFileOverrideEntity,
  SubjectEntity,
  TimeLayoutEntity,
  TimeLayoutItemEntity,
  OperationLogEntity,
  InvitationEntity,
  ApiKeyEntity,
  ClassPlanEntity,
  ClassPlanClassEntity,
  DistributionSetEntity,
  CommandEntity,
  CommandResultEntity,
  AuditLogEntity,
  ConfigUploadEntity,
  AppSettingEntity,
];

@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forRootAsync({
      inject: [AppConfigService],
      useFactory: (config: AppConfigService): TypeOrmModuleOptions => {
        const base = {
          entities: ENTITIES,
          synchronize: config.db.synchronize,
          logging: config.db.logging,
        };
        if (config.dbType === 'sqlite') {
          fs.mkdirSync(path.dirname(config.sqlitePath), { recursive: true });
          return { ...base, type: 'better-sqlite3' as const, database: config.sqlitePath };
        }
        return {
          ...base,
          type: 'mysql' as const,
          host: config.db.host,
          port: config.db.port,
          username: config.db.username,
          password: config.db.password,
          database: config.db.database,
          charset: 'utf8mb4',
          timezone: 'Z',
        };
      },
    }),
    SessionModule,
    PushModule,
    VersionsModule,
    ResolutionModule,
    EventsModule,
    SettingsModule,
    AuthModule,
    UsersModule,
    InstancesModule,
    ProfilesModule,
    DistributionModule,
    CommandsModule,
    AuditsModule,
    UploadsModule,
    DashboardModule,
    ManagementFilesModule,
    McpModule,
    OperationLogsModule,
    ApiKeysModule,
    InvitationsModule,
    GatewayModule,
    GrpcModule,
    SeedModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_INTERCEPTOR, useClass: OperationLogsInterceptor },
  ],
})
export class AppModule {}
