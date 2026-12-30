import { Injectable } from '@nestjs/common';
import type { DashboardDto } from '@archipelago/shared';
import { InstancesService } from '../instances/instances.service';
import { CommandsService } from '../commands/commands.service';
import { AuditsService } from '../audits/audits.service';
import { UploadsService } from '../uploads/uploads.service';
import { SettingsService } from '../settings/settings.service';
import { AppConfigService } from '../../config/app-config.service';

@Injectable()
export class DashboardService {
  private readonly startedAt = Date.now();

  constructor(
    private readonly instances: InstancesService,
    private readonly commands: CommandsService,
    private readonly audits: AuditsService,
    private readonly uploads: UploadsService,
    private readonly settings: SettingsService,
    private readonly config: AppConfigService,
  ) {}

  async get(): Promise<DashboardDto> {
    const [instanceStats, commandStats, auditsLast24h, uploadsTotal, organizationName, coreVersion, httpUrl, grpcUrl, key, recentCommands, recentAudits, onlineList] =
      await Promise.all([
        this.instances.stats(),
        this.commands.statsLast24h(),
        this.audits.countLast24h(),
        this.uploads.count(),
        this.settings.getOrganizationName(),
        this.settings.getCoreVersion(),
        this.settings.getHttpUrl(),
        this.settings.getGrpcUrl(),
        this.settings.getServerKeyInfo(),
        this.commands.recent(5),
        this.audits.recent(6),
        this.instances.list({ status: 'online', page: 1, pageSize: 12 }),
      ]);

    return {
      instances: instanceStats,
      commands: { last24h: commandStats.total, delivered: commandStats.delivered, failed: commandStats.failed },
      audits: { last24h: auditsLast24h },
      uploads: { total: uploadsTotal },
      server: {
        organizationName,
        coreVersion,
        protocolVersion: this.config.protocolVersion,
        httpUrl,
        grpcUrl,
        keyFingerprint: key.fingerprint,
        uptimeSeconds: Math.round((Date.now() - this.startedAt) / 1000),
      },
      recentCommands,
      recentAudits,
      onlineInstances: onlineList.items,
    };
  }
}
