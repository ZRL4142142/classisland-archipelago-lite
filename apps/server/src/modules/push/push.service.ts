import { Injectable, Logger } from '@nestjs/common';
import { CommandTypes, Retcode } from '@archipelago/shared';
import { SessionRegistry } from '../session/session-registry.service';
import { encodeMessage, MESSAGE } from '../grpc/proto';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { InstanceEntity } from '../../database/entities';

export interface PushResult {
  delivered: boolean;
  error: string | null;
}

@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);

  constructor(
    private readonly sessions: SessionRegistry,
    @InjectRepository(InstanceEntity) private readonly instances: Repository<InstanceEntity>,
  ) {}

  /** 向在线客户端的命令流写入一条指令 */
  send(cuid: string, type: number, payload: Buffer): PushResult {
    const session = this.sessions.get(cuid);
    if (!session || !session.activated || !session.call) {
      return { delivered: false, error: '客户端当前不在线' };
    }
    try {
      session.call.write({ RetCode: Retcode.Success, Type: type, Payload: payload });
      return { delivered: true, error: null };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`向 ${cuid} 发送命令失败：${message}`);
      return { delivered: false, error: message };
    }
  }

  /** 通知客户端清单/数据已更新（客户端会重新拉取清单） */
  async notifyDataUpdated(instanceIds: number[]): Promise<void> {
    if (instanceIds.length === 0) return;
    const instances = await this.instances.find({ where: instanceIds.map((id) => ({ id })) });
    const payload = Buffer.alloc(0);
    for (const instance of instances) {
      if (!this.sessions.isOnline(instance.cuid)) continue;
      this.send(instance.cuid, CommandTypes.DataUpdated, payload);
    }
  }

  heartBeatPayload(): Buffer {
    return encodeMessage(MESSAGE.HeartBeat, { isOnline: true });
  }
}
