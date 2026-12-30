import { Injectable, Logger } from '@nestjs/common';
import type { ServerDuplexStream, ServerUnaryCall, sendUnaryData } from '@grpc/grpc-js';
import { randomUUID } from 'crypto';
import { Retcode, CommandTypes, MSP_METADATA, AuditEvents } from '@archipelago/shared';
import { SettingsService } from '../settings/settings.service';
import { SessionRegistry } from '../session/session-registry.service';
import { InstancesService } from '../instances/instances.service';
import { AuditsService } from '../audits/audits.service';
import { UploadsService } from '../uploads/uploads.service';
import { EventsService } from '../../common/events/events.service';
import { AppConfigService } from '../../config/app-config.service';
import { AUDIT_EVENT_MESSAGES, MESSAGE, decodeMessage, encodeMessage } from './proto';

type UnaryCall = ServerUnaryCall<any, any>;

function meta(call: { metadata?: { get: (key: string) => unknown[] } }, key: string): string {
  const values = call.metadata?.get(key) ?? [];
  const first = values[0];
  return typeof first === 'string' ? first : first ? String(first) : '';
}

function remoteAddressOf(call: any): string {
  const peer = typeof call?.getPeer === 'function' ? call.getPeer() : '';
  return peer.replace(/^ipv4:|ipv6:|unix:/, '');
}

@Injectable()
export class GrpcHandlersService {
  private readonly logger = new Logger(GrpcHandlersService.name);

  constructor(
    private readonly settings: SettingsService,
    private readonly sessions: SessionRegistry,
    private readonly instances: InstancesService,
    private readonly audits: AuditsService,
    private readonly uploads: UploadsService,
    private readonly events: EventsService,
    private readonly config: AppConfigService,
  ) {}

  /* ================= Handshake ================= */

  beginHandshake = async (call: UnaryCall, callback: sendUnaryData<any>): Promise<void> => {
    const req = call.request ?? {};
    const cuid = String(req.ClientUid ?? '').trim();
    const mac = String(req.ClientMac ?? '').trim();
    const encrypted = String(req.ChallengeTokenEncrypted ?? '');

    try {
      if (!cuid) {
        return callback(null, { Retcode: Retcode.HandshakeClientRejected, Message: '缺少客户端标识' });
      }
      const instance = await this.instances.findByCuid(cuid);
      if (!instance) {
        return callback(null, { Retcode: Retcode.HandshakeClientRejected, Message: '找不到对应的客户端，请先注册实例' });
      }
      if (instance.mac && mac && instance.mac.toUpperCase() !== mac.toUpperCase()) {
        this.logger.warn(`客户端 ${cuid} MAC 校验失败：期望 ${instance.mac}，实际 ${mac}`);
        return callback(null, { Retcode: Retcode.HandshakeClientRejected, Message: '客户端 MAC 地址验证失败' });
      }
      if (encrypted.length > 8192) {
        return callback(null, { Retcode: Retcode.HandshakeClientRejected, Message: '提供的挑战令牌太长' });
      }

      const decrypted = await this.settings.decryptChallenge(encrypted);
      this.sessions.putPendingHandshake(cuid, decrypted, mac);
      const key = await this.settings.getServerKey();

      this.logger.log(`客户端 ${cuid} 第一次握手成功`);
      return callback(null, {
        Retcode: Retcode.Success,
        Message: '',
        ChallengeTokenDecrypted: decrypted,
        ServerPublicKey: key.publicKey,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`客户端 ${cuid} 握手失败：${message}`);
      return callback(null, { Retcode: Retcode.HandshakeClientRejected, Message: `挑战令牌解密失败：${message}` });
    }
  };

  completeHandshake = async (call: UnaryCall, callback: sendUnaryData<any>): Promise<void> => {
    const req = call.request ?? {};
    const cuid = meta(call, MSP_METADATA.cuid);

    if (!req.Accepted) {
      this.logger.warn(`客户端 ${cuid || '(未知)'} 拒绝了服务器密钥，握手终止`);
      return callback(null, { Retcode: Retcode.Success, Message: '' });
    }
    if (!cuid) {
      return callback(null, { Retcode: Retcode.HandshakeClientRejected, Message: '缺少客户端标识' });
    }

    const pending = this.sessions.takePendingHandshake(cuid);
    if (!pending) {
      return callback(null, { Retcode: Retcode.HandshakeClientRejected, Message: '握手上下文不存在或已过期，请重新握手' });
    }

    const sessionId = Buffer.from(randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, ''), 'hex')
      .toString('base64')
      .slice(0, 44);
    this.sessions.createSession(cuid, sessionId, remoteAddressOf(call));
    this.logger.log(`客户端 ${cuid} 握手完成，会话 ${sessionId.slice(0, 8)}…`);
    return callback(null, { Retcode: Retcode.Success, Message: '', SessionId: sessionId });
  };

  /* ================= ClientRegister ================= */

  register = async (call: UnaryCall, callback: sendUnaryData<any>): Promise<void> => {
    const req = call.request ?? {};
    const cuid = String(req.ClientUid ?? '').trim();
    const clientId = String(req.ClientId ?? '').trim();
    const mac = String(req.ClientMac ?? '').trim();

    try {
      if (!cuid) {
        return callback(null, { Retcode: Retcode.InvalidRequest, Message: '缺少 ClientUid', ServerPublicKey: '' });
      }
      const key = await this.settings.getServerKey();
      const result = await this.instances.register({ cuid, clientId, mac, remoteAddress: remoteAddressOf(call) });
      return callback(null, {
        Retcode: result.alreadyRegistered ? Retcode.Registered : Retcode.Success,
        Message: result.alreadyRegistered ? 'Client has already been registered' : '',
        ServerPublicKey: key.publicKey,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`注册实例失败：${message}`);
      const key = await this.settings.getServerKey().catch(() => null);
      return callback(null, {
        Retcode: message.includes('不允许') ? Retcode.InvalidRequest : Retcode.ServerInternalError,
        Message: message,
        ServerPublicKey: key?.publicKey ?? '',
      });
    }
  };

  unRegister = async (call: UnaryCall, callback: sendUnaryData<any>): Promise<void> => {
    const req = call.request ?? {};
    const cuid = String(req.ClientUid ?? '').trim();
    const instance = await this.instances.findByCuid(cuid);
    if (!instance) {
      return callback(null, { Retcode: Retcode.ClientNotFound, Message: 'Client not found.', ServerPublicKey: '' });
    }
    this.sessions.destroy(cuid, '客户端注销');
    await this.instances.remove(instance.id);
    this.logger.log(`客户端 ${cuid} 已注销`);
    return callback(null, { Retcode: Retcode.Success, Message: '', ServerPublicKey: '' });
  };

  /* ================= ClientCommandDeliver ================= */

  listenCommand = (call: ServerDuplexStream<any, any>): void => {
    const cuid = meta(call, MSP_METADATA.cuid);
    const sessionId = meta(call, MSP_METADATA.session);
    const protocolName = meta(call, MSP_METADATA.protocolName);
    const protocolVersion = meta(call, MSP_METADATA.protocolVersion);

    if (protocolName && protocolName !== this.config.protocolName) {
      this.logger.warn(`客户端 ${cuid} 协议名不匹配：${protocolName}`);
    }

    const session = sessionId ? this.sessions.findBySessionId(sessionId) : undefined;
    if (!cuid || !session || session.cuid !== cuid) {
      this.logger.warn(`拒绝命令流连接：cuid=${cuid} session=${sessionId ? sessionId.slice(0, 8) + '…' : '(空)'}`);
      call.write({ RetCode: Retcode.InvalidRequest, Type: CommandTypes.DefaultCommand, Payload: Buffer.alloc(0) });
      call.end();
      return;
    }

    const attached = this.sessions.attach(cuid, call, remoteAddressOf(call));
    if (!attached) {
      call.write({ RetCode: Retcode.InvalidRequest, Type: CommandTypes.DefaultCommand, Payload: Buffer.alloc(0) });
      call.end();
      return;
    }

    this.logger.log(`客户端 ${cuid} 已建立命令流（协议 ${protocolVersion || '未知'}）`);
    void this.instances.markOnline(cuid, attached.remoteAddress);

    // 首次握手后主动发一个 Pong，便于客户端确认通道可用
    call.write({
      RetCode: Retcode.Success,
      Type: CommandTypes.Pong,
      Payload: encodeMessage(MESSAGE.HeartBeat, { isOnline: true }),
    });

    const close = (reason: string) => {
      if (this.sessions.get(cuid)?.call === call) {
        this.sessions.detach(cuid, reason);
        void this.instances.markOffline(cuid);
      }
    };

    call.on('data', (request: any) => {
      const type = Number(request?.Type ?? 0);
      this.sessions.touch(cuid);
      if (type === CommandTypes.Ping) {
        call.write({
          RetCode: Retcode.Success,
          Type: CommandTypes.Pong,
          Payload: encodeMessage(MESSAGE.HeartBeat, { isOnline: true }),
        });
        return;
      }
      this.logger.debug(`客户端 ${cuid} 发送了未处理的命令类型 ${type}`);
      call.write({ RetCode: Retcode.InvalidRequest, Type: CommandTypes.DefaultCommand, Payload: Buffer.alloc(0) });
    });

    call.on('end', () => close('客户端主动结束'));
    call.on('error', (error: Error) => close(`流错误：${error.message}`));
    call.on('cancelled', () => close('连接被取消'));
  };

  /* ================= ConfigUpload ================= */

  uploadConfig = async (call: UnaryCall, callback: sendUnaryData<any>): Promise<void> => {
    const req = call.request ?? {};
    const requestGuid = String(req.RequestGuidId ?? '');
    const payload = String(req.Payload ?? '');
    const cuid = meta(call, MSP_METADATA.cuid);

    try {
      const pending = requestGuid ? this.sessions.takeConfigRequest(requestGuid) : null;
      const instance = await this.instances.findByCuid(pending?.cuid ?? cuid);
      if (!instance) {
        return callback(null, { Retcode: Retcode.ClientNotFound, Message: '找不到对应的客户端' });
      }
      const upload = await this.uploads.create({
        instanceId: instance.id,
        cuid: instance.cuid,
        instanceName: instance.name || instance.clientId || instance.cuid,
        requestGuid,
        configType: pending?.configType ?? 0,
        payload,
      });
      this.events.publish({ type: 'upload.received', upload });
      this.logger.log(`收到客户端 ${instance.cuid} 上传的配置（类型 ${pending?.configType ?? 0}）`);
      return callback(null, { Retcode: Retcode.Success, Message: '' });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`保存上传配置失败：${message}`);
      return callback(null, { Retcode: Retcode.ServerInternalError, Message: message });
    }
  };

  /* ================= Audit ================= */

  logEvent = async (call: UnaryCall, callback: sendUnaryData<any>): Promise<void> => {
    const req = call.request ?? {};
    const event = Number(req.Event ?? AuditEvents.DefaultEvent);
    const cuid = meta(call, MSP_METADATA.cuid);
    const timestampUtc = Number(req.TimestampUtc ?? Math.floor(Date.now() / 1000));
    const rawPayload = req.Payload as Buffer | Uint8Array | undefined;

    try {
      const instance = await this.instances.findByCuid(cuid);
      if (!instance) {
        return callback(null, { Retcode: Retcode.ClientNotFound, Message: '找不到对应的客户端' });
      }

      let payload: unknown = null;
      const messageName = AUDIT_EVENT_MESSAGES[event];
      if (messageName && rawPayload && rawPayload.length > 0) {
        try {
          payload = decodeMessage(messageName, Buffer.from(rawPayload));
        } catch (error) {
          payload = { raw: Buffer.from(rawPayload).toString('base64'), decodeError: String(error) };
        }
      } else if (rawPayload && rawPayload.length > 0) {
        payload = { raw: Buffer.from(rawPayload).toString('base64') };
      }

      const audit = await this.audits.create({
        instanceId: instance.id,
        cuid: instance.cuid,
        instanceName: instance.name || instance.clientId || instance.cuid,
        event,
        payload,
        timestampUtc,
      });
      this.events.publish({ type: 'audit.received', audit });
      return callback(null, { Retcode: Retcode.Success, Message: '' });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`记录审计事件失败：${message}`);
      return callback(null, { Retcode: Retcode.ServerInternalError, Message: message });
    }
  };
}
