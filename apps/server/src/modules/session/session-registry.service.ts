import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import type { ServerDuplexStream } from '@grpc/grpc-js';
import { AppConfigService } from '../../config/app-config.service';
import type { ConfigType } from '@archipelago/shared';

export interface ClientSession {
  cuid: string;
  sessionId: string;
  createdAt: number;
  connectedAt: number | null;
  remoteAddress: string;
  lastPingAt: number | null;
  activated: boolean;
  call: ServerDuplexStream<any, any> | null;
}

export interface PendingHandshake {
  challenge: string;
  mac: string;
  at: number;
}

export interface PendingConfigRequest {
  instanceId: number;
  cuid: string;
  configType: ConfigType;
  at: number;
}

/**
 * 运行时注册表：客户端会话、握手上下文、配置上传请求。
 * 单进程内存态；多实例部署时需要替换为 Redis 等共享实现。
 */
@Injectable()
export class SessionRegistry implements OnModuleDestroy {
  private readonly logger = new Logger(SessionRegistry.name);
  private readonly sessions = new Map<string, ClientSession>();
  private readonly pendingHandshakes = new Map<string, PendingHandshake>();
  private readonly pendingConfigRequests = new Map<string, PendingConfigRequest>();
  private readonly sweeper: NodeJS.Timeout;

  constructor(private readonly config: AppConfigService) {
    this.sweeper = setInterval(() => this.sweep(), 15_000);
    this.sweeper.unref?.();
  }

  onModuleDestroy(): void {
    clearInterval(this.sweeper);
    this.dropAll('服务关闭');
  }

  /* ---------- 握手 ---------- */

  putPendingHandshake(cuid: string, challenge: string, mac: string): void {
    this.pendingHandshakes.set(cuid, { challenge, mac, at: Date.now() });
  }

  takePendingHandshake(cuid: string): PendingHandshake | null {
    const pending = this.pendingHandshakes.get(cuid) ?? null;
    this.pendingHandshakes.delete(cuid);
    if (pending && Date.now() - pending.at > 120_000) return null;
    return pending;
  }

  /* ---------- 会话 ---------- */

  createSession(cuid: string, sessionId: string, remoteAddress: string): ClientSession {
    const previous = this.sessions.get(cuid);
    if (previous?.call) {
      try {
        previous.call.end();
      } catch {
        /* ignore */
      }
    }
    const session: ClientSession = {
      cuid,
      sessionId,
      createdAt: Date.now(),
      connectedAt: null,
      remoteAddress,
      lastPingAt: null,
      activated: false,
      call: null,
    };
    this.sessions.set(cuid, session);
    return session;
  }

  get(cuid: string): ClientSession | undefined {
    return this.sessions.get(cuid);
  }

  findBySessionId(sessionId: string): ClientSession | undefined {
    for (const session of this.sessions.values()) {
      if (session.sessionId === sessionId) return session;
    }
    return undefined;
  }

  isOnline(cuid: string): boolean {
    const session = this.sessions.get(cuid);
    return Boolean(session?.activated && session.call);
  }

  onlineCuids(): string[] {
    return [...this.sessions.values()].filter((s) => s.activated && s.call).map((s) => s.cuid);
  }

  attach(cuid: string, call: ServerDuplexStream<any, any>, remoteAddress: string): ClientSession | null {
    const session = this.sessions.get(cuid);
    if (!session) return null;
    session.call = call;
    session.activated = true;
    session.connectedAt = Date.now();
    session.lastPingAt = Date.now();
    session.remoteAddress = remoteAddress || session.remoteAddress;
    return session;
  }

  touch(cuid: string): void {
    const session = this.sessions.get(cuid);
    if (session) session.lastPingAt = Date.now();
  }

  detach(cuid: string, reason = '连接断开'): void {
    const session = this.sessions.get(cuid);
    if (!session) return;
    this.logger.log(`客户端 ${cuid} 命令流断开：${reason}`);
    session.call = null;
    session.activated = false;
    this.sessions.delete(cuid);
  }

  destroy(cuid: string, reason = '主动断开'): void {
    const session = this.sessions.get(cuid);
    if (!session) return;
    try {
      session.call?.end();
    } catch {
      /* ignore */
    }
    this.sessions.delete(cuid);
    this.logger.log(`已销毁客户端 ${cuid} 的会话：${reason}`);
  }

  dropAll(reason: string): string[] {
    const cuids = [...this.sessions.keys()];
    for (const cuid of cuids) this.destroy(cuid, reason);
    this.pendingHandshakes.clear();
    return cuids;
  }

  list(): ClientSession[] {
    return [...this.sessions.values()];
  }

  /* ---------- 配置上传请求 ---------- */

  registerConfigRequest(requestGuid: string, data: Omit<PendingConfigRequest, 'at'>): void {
    this.pendingConfigRequests.set(requestGuid, { ...data, at: Date.now() });
    if (this.pendingConfigRequests.size > 500) {
      const oldest = [...this.pendingConfigRequests.entries()].sort((a, b) => a[1].at - b[1].at).slice(0, 100);
      for (const [key] of oldest) this.pendingConfigRequests.delete(key);
    }
  }

  takeConfigRequest(requestGuid: string): PendingConfigRequest | null {
    const pending = this.pendingConfigRequests.get(requestGuid) ?? null;
    this.pendingConfigRequests.delete(requestGuid);
    return pending;
  }

  /* ---------- 清理 ---------- */

  private sweep(): void {
    const timeoutMs = this.config.sessionIdleTimeoutSeconds * 1000;
    const now = Date.now();
    for (const session of [...this.sessions.values()]) {
      if (session.activated && session.lastPingAt && now - session.lastPingAt > timeoutMs) {
        this.logger.warn(`客户端 ${session.cuid} 心跳超时（${Math.round((now - session.lastPingAt) / 1000)}s），断开连接`);
        this.destroy(session.cuid, '心跳超时');
      } else if (!session.activated && now - session.createdAt > 120_000) {
        this.sessions.delete(session.cuid);
      }
    }
  }
}
