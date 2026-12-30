import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { OperationLogEntity } from '../../database/entities';

export type OperationOutcome = 'pending' | 'denied' | 'ok' | 'failed';

export interface OperationLogInput {
  actor: string;
  actorRole: string;
  action: string;
  target?: string;
  detail?: unknown;
  outcome: OperationOutcome;
  message?: string;
}

@Injectable()
export class OperationLogsService {
  private readonly logger = new Logger(OperationLogsService.name);

  constructor(@InjectRepository(OperationLogEntity) private readonly repo: Repository<OperationLogEntity>) {}

  /** 记录一条控制面操作；审计写入失败不影响主流程 */
  async record(input: OperationLogInput): Promise<void> {
    try {
      await this.repo.save(
        this.repo.create({
          actor: input.actor,
          actorRole: input.actorRole,
          action: input.action,
          target: input.target ?? '',
          detail: input.detail ?? null,
          outcome: input.outcome,
          message: input.message ?? '',
        }),
      );
    } catch (error) {
      this.logger.warn(`写入操作审计失败：${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async list(query: { action?: string; actor?: string; outcome?: OperationOutcome; page?: number; pageSize?: number } = {}) {
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 20));
    const qb = this.repo.createQueryBuilder('o');
    if (query.action) qb.andWhere('o.action LIKE :action', { action: `%${query.action}%` });
    if (query.actor) qb.andWhere('o.actor LIKE :actor', { actor: `%${query.actor}%` });
    if (query.outcome) qb.andWhere('o.outcome = :outcome', { outcome: query.outcome });
    const total = await qb.getCount();
    const rows = await qb.orderBy('o.id', 'DESC').skip((page - 1) * pageSize).take(pageSize).getMany();
    return {
      total,
      page,
      pageSize,
      items: rows.map((row) => ({
        id: row.id,
        actor: row.actor,
        actorRole: row.actorRole,
        action: row.action,
        target: row.target,
        outcome: row.outcome,
        message: row.message,
        detail: row.detail,
        createdAt: row.createdAt,
      })),
    };
  }
}
