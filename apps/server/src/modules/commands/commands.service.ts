import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, MoreThanOrEqual, Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import {
  CommandTypes,
  type CommandDto,
  type CommandRequest,
  type CommandResultDto,
  type ConfigType,
  type ConsoleCommandType,
  type GetClientConfigPayload,
  type Paginated,
  type SendNotificationPayload,
} from '@archipelago/shared';
import { CommandEntity, CommandResultEntity, InstanceEntity, InstanceGroupEntity } from '../../database/entities';
import { SessionRegistry } from '../session/session-registry.service';
import { PushService } from '../push/push.service';
import { EventsService } from '../../common/events/events.service';
import { encodeMessage, MESSAGE } from '../grpc/proto';

const COMMAND_TYPE_MAP: Record<ConsoleCommandType, number> = {
  notification: CommandTypes.SendNotification,
  restart: CommandTypes.RestartApp,
  dataUpdated: CommandTypes.DataUpdated,
  getClientConfig: CommandTypes.GetClientConfig,
};

@Injectable()
export class CommandsService {
  private readonly logger = new Logger(CommandsService.name);

  constructor(
    @InjectRepository(CommandEntity) private readonly commands: Repository<CommandEntity>,
    @InjectRepository(CommandResultEntity) private readonly results: Repository<CommandResultEntity>,
    @InjectRepository(InstanceEntity) private readonly instances: Repository<InstanceEntity>,
    @InjectRepository(InstanceGroupEntity) private readonly groups: Repository<InstanceGroupEntity>,
    private readonly sessions: SessionRegistry,
    private readonly push: PushService,
    private readonly events: EventsService,
  ) {}

  async send(request: CommandRequest, createdBy = ''): Promise<CommandDto> {
    if (!COMMAND_TYPE_MAP[request.type]) throw new BadRequestException('不支持的命令类型');
    const targets = await this.resolveTargets(request);
    if (targets.length === 0) throw new BadRequestException('没有匹配的目标实例');

    const command = await this.commands.save(
      this.commands.create({
        type: request.type,
        payload: request.payload ?? {},
        targetSummary: await this.describeTarget(request, targets),
        note: request.note ?? '',
        createdBy,
      }),
    );

    const resultRows: CommandResultEntity[] = [];
    for (const instance of targets) {
      let payload: Buffer = Buffer.alloc(0);
      try {
        if (request.type === 'notification') {
          payload = this.encodeNotification((request.payload ?? {}) as unknown as SendNotificationPayload);
        } else if (request.type === 'getClientConfig') {
          const configType = Number((request.payload as GetClientConfigPayload)?.configType ?? 0) as ConfigType;
          const requestGuid = randomUUID();
          this.sessions.registerConfigRequest(requestGuid, { instanceId: instance.id, cuid: instance.cuid, configType });
          payload = encodeMessage(MESSAGE.GetClientConfig, { RequestGuid: requestGuid, ConfigType: configType });
        }
      } catch (error) {
        resultRows.push(
          this.results.create({
            commandId: command.id,
            instanceId: instance.id,
            cuid: instance.cuid,
            instanceName: instance.name || instance.clientId || instance.cuid,
            status: 'failed',
            error: `载荷编码失败：${(error as Error).message}`,
          }),
        );
        continue;
      }

      const pushed = this.push.send(instance.cuid, COMMAND_TYPE_MAP[request.type], payload);
      resultRows.push(
        this.results.create({
          commandId: command.id,
          instanceId: instance.id,
          cuid: instance.cuid,
          instanceName: instance.name || instance.clientId || instance.cuid,
          status: pushed.delivered ? 'delivered' : 'offline',
          error: pushed.error,
        }),
      );
    }

    const saved = await this.results.save(resultRows);
    const dto = this.toDto(command, saved);
    this.events.publish({ type: 'command.sent', command: dto });
    this.logger.log(`命令 ${request.type} 已下发：送达 ${dto.delivered}，离线 ${dto.offline}，失败 ${dto.failed}`);
    return dto;
  }

  private encodeNotification(payload: SendNotificationPayload): Buffer {
    return encodeMessage(MESSAGE.SendNotification, {
      MessageMask: payload.messageMask ?? '集控通知',
      MessageContent: payload.messageContent ?? '',
      OverlayIconLeft: Number(payload.overlayIconLeft ?? 0),
      OverlayIconRight: Number(payload.overlayIconRight ?? 0),
      IsEmergency: Boolean(payload.isEmergency),
      IsSpeechEnabled: Boolean(payload.isSpeechEnabled),
      IsEffectEnabled: Boolean(payload.isEffectEnabled),
      IsSoundEnabled: Boolean(payload.isSoundEnabled),
      IsTopmost: Boolean(payload.isTopmost),
      DurationSeconds: Number(payload.durationSeconds ?? 5),
      RepeatCounts: Number(payload.repeatCounts ?? 1),
    });
  }

  private async resolveTargets(request: CommandRequest): Promise<InstanceEntity[]> {
    const target = request.target ?? { type: 'all' };
    if (target.type === 'all') return this.instances.find();
    if (target.type === 'group') {
      const ids = (target.ids ?? []).map(Number).filter(Number.isFinite);
      if (ids.length === 0) throw new BadRequestException('请选择至少一个分组');
      return this.instances.find({ where: { groupId: In(ids) } });
    }
    const ids = (target.ids ?? []).map(Number).filter(Number.isFinite);
    if (ids.length === 0) throw new BadRequestException('请选择至少一个实例');
    return this.instances.find({ where: { id: In(ids) } });
  }

  private async describeTarget(request: CommandRequest, targets: InstanceEntity[]): Promise<string> {
    const target = request.target ?? { type: 'all' };
    if (target.type === 'all') return `全部实例（${targets.length}）`;
    if (target.type === 'group') {
      const groups = await this.groups.find({ where: { id: In((target.ids ?? []).map(Number)) } });
      return `分组：${groups.map((g) => g.name).join('、')}（${targets.length}）`;
    }
    const names = targets.slice(0, 3).map((i) => i.name || i.clientId || i.cuid.slice(0, 8));
    const suffix = targets.length > 3 ? ` 等 ${targets.length} 个实例` : '';
    return `实例：${names.join('、')}${suffix}`;
  }

  async list(query: { page: number; pageSize: number }): Promise<Paginated<CommandDto>> {
    const [rows, total] = await this.commands.findAndCount({
      order: { id: 'DESC' },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      relations: { results: true },
    });
    return { items: rows.map((row) => this.toDto(row, row.results ?? [])), total, page: query.page, pageSize: query.pageSize };
  }

  async recent(limit = 5): Promise<CommandDto[]> {
    const rows = await this.commands.find({ order: { id: 'DESC' }, take: limit, relations: { results: true } });
    return rows.map((row) => this.toDto(row, row.results ?? []));
  }

  async statsLast24h(): Promise<{ total: number; delivered: number; failed: number }> {
    const since = new Date(Date.now() - 24 * 3600 * 1000);
    const rows = await this.commands.find({ where: { createdAt: MoreThanOrEqual(since) } as any, relations: { results: true } });
    let delivered = 0;
    let failed = 0;
    for (const row of rows) {
      for (const result of row.results ?? []) {
        if (result.status === 'delivered') delivered += 1;
        if (result.status === 'failed') failed += 1;
      }
    }
    return { total: rows.length, delivered, failed };
  }

  private toDto(command: CommandEntity, results: CommandResultEntity[]): CommandDto {
    const mapped: CommandResultDto[] = results.map((r) => ({
      instanceId: r.instanceId,
      cuid: r.cuid,
      instanceName: r.instanceName,
      status: r.status,
      error: r.error,
    }));
    return {
      id: command.id,
      type: command.type,
      payload: command.payload,
      targetSummary: command.targetSummary,
      note: command.note,
      createdBy: command.createdBy,
      createdAt: command.createdAt.toISOString(),
      delivered: mapped.filter((r) => r.status === 'delivered').length,
      failed: mapped.filter((r) => r.status === 'failed').length,
      offline: mapped.filter((r) => r.status === 'offline').length,
      results: mapped,
    };
  }
}
