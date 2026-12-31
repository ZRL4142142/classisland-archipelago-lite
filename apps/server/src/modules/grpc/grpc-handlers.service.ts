import { Injectable, Logger } from '@nestjs/common';
import type { ServerDuplexStream, ServerUnaryCall, sendUnaryData } from '@grpc/grpc-js';
import { randomUUID } from 'crypto';
import { Retcode, CommandTypes, MSP_METADATA, AuditEvents } from '@archipelago/shared';
import { SettingsService } from '../settings/settings.service';
import { SessionRegistry, type ClientSession } from '../session/session-registry.service';
import { InstancesService } from '../instances/instances.service';
import { AuditsService } from '../audits/audits.service';
import { UploadsService } from '../uploads/uploads.service';
import { EventsService } from '../../common/events/events.service';
import { AppConfigService } from '../../config/app-config.service';
import { normalizeMac, validateHandshakeMac, validateProtocolMeta } from '../../common/grpc-auth.util';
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

  /** 校验协议名与协议版本 metadata；通过返回 null */
  private protocolError(call: any): string | null {
    return validateProtocolMeta(
      meta(call, MSP_METADATA.protocolName),
      meta(call, MSP_METADATA.protocolVersion),
      this.config.protocolName,
      this.config.protocolVersion,
    );
  }

  /** 取当前调用携带的会话，并确认会话确实属于该 cuid */
  private sessionOf(call: any, cuid: string): ClientSession | undefined {
    const sessionId = meta(call, MSP_METADATA.session);
    if (!cuid || !sessionId) return undefined;
    const session = this.sessions.findBySessionId(sessionId);
    if (!session || session.cuid !== cuid) return undefined;
    return session;
  }

  /* ================= Handshake ================= */

  beginHandshake = async (call: UnaryCall, callback: sendUnaryData<any>): Promise<void> => {
    const req = call.request ?? {};
    const cuid = String(req.ClientUid ?? '').trim();
    const mac = String(req.ClientMac ?? '').trim();
    const encrypted = String(req.ChallengeTokenEncrypted ?? '').trim();

    try {
      const protocolError = this.protocolError(call);
      if (protocolError) {
        this.logger.warn(`拒绝握手（${cuid || '未知客户端'}）：${protocolError}`);
        return callback(null, { Retcode: Retcode.HandshakeClientRejected, Message: protocolError });
      }
      if (!cuid) {
        return callback(null, { Retcode: Retcode.HandshakeClientRejected, Message: '缺少客户端标识' });
      }
      const instance = await this.instances.findByCuid(cuid);
      if (!instance) {
        return callback(null, { Retcode: Retcode.HandshakeClientRejected, Message: '找不到对应的客户端，请先注册实例' });
      }
      // 严格 MAC 校验：空 MAC 不再能绕过；实例未登记 MAC 也会被拒绝
      const macError = validateHandshakeMac(instance.mac, mac);
      if (macError) {
        this.logger.warn(`客户端 ${cuid} 握手被拒绝：${macError}（已登记 ${normalizeMac(instance.mac) || '空'}，请求 ${normalizeMac(mac) || '空'}）`);
        return callback(null, { Retcode: Retcode.HandshakeClientRejected, Message: macError });
      }
      if (!encrypted) {
        return callback(null, { Retcode: Retcode.HandshakeClientRejected, Message: '缺少挑战令牌密文（ChallengeTokenEncrypted）' });
      }
      if (encrypted.length > 8192) {
        return callback(null, { Retcode: Retcode.HandshakeClientRejected, Message: '提供的挑战令牌太长' });
      }

      const decrypted = await this.settings.decryptChallenge(encrypted);
      this.sessions.putPendingHandshake(cuid, decrypted, normalizeMac(mac));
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

    const protocolError = this.protocolError(call);
    if (protocolError) {
      this.logger.warn(`拒绝握手完成（${cuid || '未知客户端'}）：${protocolError}`);
      return callback(null, { Retcode: Retcode.HandshakeClientRejected, Message: protocolError });
    }
    if (!req.Accepted) {
      this.logger.warn(`客户端 ${cuid || '(未知)'} 拒绝了服务器密钥，握手终止`);
      return callback(null, { Retcode: Retcode.Success, Message: '' });
    }
    if (!cuid) {
      return callback(null, { Retcode: Retcode.HandshakeClientRejected, Message: '缺少客户端标识' });
    }

    // 只接受「同一次握手」留下的待确认上下文（一次性，120 秒过期），且必须已通过 MAC 校验
    const pending = this.sessions.takePendingHandshake(cuid);
    if (!pending) {
      return callback(null, { Retcode: Retcode.HandshakeClientRejected, Message: '握手上下文不存在或已过期，请重新握手' });
    }
    const instance = await this.instances.findByCuid(cuid);
    if (!instance) {
      return callback(null, { Retcode: Retcode.HandshakeClientRejected, Message: '找不到对应的客户端，请先注册实例' });
    }
    if (!pending.mac || normalizeMac(instance.mac) !== pending.mac) {
      return callback(null, { Retcode: Retcode.HandshakeClientRejected, Message: '客户端 MAC 地址已发生变化，请重新注册后再握手' });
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
    const mac = normalizeMac(req.ClientMac);

    try {
      const protocolError = this.protocolError(call);
      if (protocolError) {
        this.logger.warn(`拒绝注册（${cuid || '未知客户端'}）：${protocolError}`);
        return callback(null, { Retcode: Retcode.InvalidRequest, Message: protocolError, ServerPublicKey: '' });
      }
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
    const cuid = String(req.ClientUid ?? '').trim() || meta(call, MSP_METADATA.cuid);

    try {
      const protocolError = this.protocolError(call);
      if (protocolError) {
        this.logger.warn(`拒绝注销（${cuid || '未知客户端'}）：${protocolError}`);
        return callback(null, { Retcode: Retcode.InvalidRequest, Message: protocolError, ServerPublicKey: '' });
      }
      if (!cuid) {
        return callback(null, { Retcode: Retcode.InvalidRequest, Message: '缺少 ClientUid', ServerPublicKey: '' });
      }
      const instance = await this.instances.findByCuid(cuid);
      if (!instance) {
        return callback(null, { Retcode: Retcode.ClientNotFound, Message: 'Client not found.', ServerPublicKey: '' });
      }
      // 注销属于高权限操作：必须携带有效会话，并再次核对 MAC，避免仅凭请求体里的 cuid 删除任意实例
      const session = this.sessionOf(call, cuid);
      if (!session) {
        this.logger.warn(`客户端 ${cuid} 注销被拒：缺少有效会话`);
        return callback(null, { Retcode: Retcode.InvalidRequest, Message: '缺少有效会话（session），无法注销', ServerPublicKey: '' });
      }
      const macError = validateHandshakeMac(instance.mac, req.ClientMac);
      if (macError) {
        this.logger.warn(`客户端 ${cuid} 注销被拒：${macError}`);
        return callback(null, { Retcode: Retcode.InvalidRequest, Message: macError, ServerPublicKey: '' });
      }
      this.sessions.destroy(cuid, '客户端注销');
      await this.instances.remove(instance.id);
      this.logger.log(`客户端 ${cuid} 已注销`);
      return callback(null, { Retcode: Retcode.Success, Message: '', ServerPublicKey: '' });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`注销客户端失败：${message}`);
      return callback(null, { Retcode: Retcode.ServerInternalError, Message: message, ServerPublicKey: '' });
    }
  };

  /* ================= ClientCommandDeliver ================= */

  listenCommand = (call: ServerDuplexStream<any, any>): void => {
    const cuid = meta(call, MSP_METADATA.cuid);
    const sessionId = meta(call, MSP_METADATA.session);
    const protocolVersion = meta(call, MSP_METADATA.protocolVersion);

    const protocolError = this.protocolError(call);
    if (protocolError) {
      this.logger.warn(`拒绝命令流连接（${cuid || '未知客户端'}）：${protocolError}`);
      call.write({ RetCode: Retcode.InvalidRequest, Type: CommandTypes.DefaultCommand, Payload: Buffer.alloc(0) });
      call.end();
      return;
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
      const protocolError = this.protocolError(call);
      if (protocolError) {
        return callback(null, { Retcode: Retcode.InvalidRequest, Message: protocolError });
      }
      if (!cuid || !this.sessionOf(call, cuid)) {
        this.logger.warn(`拒绝配置上传：cuid=${cuid || '(空)'} 缺少有效会话`);
        return callback(null, { Retcode: Retcode.InvalidRequest, Message: '缺少有效会话（session），无法上传配置' });
      }
      const pending = requestGuid ? this.sessions.takeConfigRequest(requestGuid) : null;
      if (pending && pending.cuid !== cuid) {
        return callback(null, { Retcode: Retcode.InvalidRequest, Message: '配置请求与当前客户端不匹配' });
      }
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
      const protocolError = this.protocolError(call);
      if (protocolError) {
        return callback(null, { Retcode: Retcode.InvalidRequest, Message: protocolError });
      }
      if (!cuid || !this.sessionOf(call, cuid)) {
        this.logger.warn(`拒绝审计上报：cuid=${cuid || '(空)'} 缺少有效会话`);
        return callback(null, { Retcode: Retcode.InvalidRequest, Message: '缺少有效会话（session），无法上报审计事件' });
      }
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
