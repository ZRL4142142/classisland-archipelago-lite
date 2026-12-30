import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import * as fs from 'fs';
import * as net from 'net';
import * as tls from 'tls';
import { AppConfigService } from '../../config/app-config.service';

/** HTTP/2 明文连接的前置帧（h2 客户端建立连接后立即发送） */
export const H2_PREFACE = Buffer.from('PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n');

export type GatewayProtocol = 'grpc' | 'web';

/** 依据连接首部判断协议：h2 前置帧 → gRPC；其余（HTTP/1.1）→ Web */
export function sniffProtocol(head: Buffer): GatewayProtocol {
  return head.length >= H2_PREFACE.length && head.subarray(0, H2_PREFACE.length).equals(H2_PREFACE) ? 'grpc' : 'web';
}

/**
 * 对外单端口网关：一个端口同时承接 Web（HTTP/1.1）与 gRPC（h2c），
 * 按连接首部把字节流原样转发到内部 HTTP / gRPC 端口（L4 隧道，不解析 HTTP/2 帧）。
 *
 * 注意：隧道转发后内部服务看到的对端是网关回环地址，
 * 单端口模式下实例的 remoteAddress 会记录为 127.0.0.1（文档中已说明）。
 */
@Injectable()
export class GatewayService implements OnModuleDestroy {
  private readonly logger = new Logger(GatewayService.name);
  private server: net.Server | tls.Server | null = null;
  private readonly sockets = new Set<net.Socket>();

  constructor(private readonly config: AppConfigService) {}

  get enabled(): boolean {
    return this.config.gatewayPort > 0;
  }

  async start(): Promise<void> {
    if (!this.enabled || this.server) return;
    const { gatewayPort, gatewayBindHost, gatewayTlsCert, gatewayTlsKey } = this.config;

    const onConnection = (socket: net.Socket) => this.handleConnection(socket);
    const server: net.Server =
      gatewayTlsCert && gatewayTlsKey
        ? tls.createServer(
            { cert: fs.readFileSync(gatewayTlsCert), key: fs.readFileSync(gatewayTlsKey), ALPNProtocols: ['h2', 'http/1.1'] },
            onConnection,
          )
        : net.createServer(onConnection);

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(gatewayPort, gatewayBindHost, () => {
        server.off('error', reject);
        resolve();
      });
    });
    this.server = server;
    this.logger.log(
      `单端口网关已启动：${gatewayBindHost}:${gatewayPort}（HTTP/1.1 → 127.0.0.1:${this.config.httpPort}，gRPC/h2c → 127.0.0.1:${this.config.grpcPort}）`,
    );
  }

  async onModuleDestroy(): Promise<void> {
    await this.stop();
  }

  async stop(): Promise<void> {
    const server = this.server;
    this.server = null;
    for (const socket of this.sockets) socket.destroy();
    this.sockets.clear();
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  private handleConnection(socket: net.Socket): void {
    this.track(socket);
    if (socket instanceof tls.TLSSocket) {
      // TLS 连接：握手完成后按 ALPN 协商结果分流（h2 → gRPC，http/1.1 → Web）
      socket.once('secure', () => {
        this.splice(socket, socket.alpnProtocol === 'h2' ? 'grpc' : 'web');
      });
      return;
    }
    socket.pause();
    const chunks: Buffer[] = [];
    let total = 0;
    const onData = (chunk: Buffer) => {
      chunks.push(chunk);
      total += chunk.length;
      if (total < H2_PREFACE.length) return;
      socket.off('data', onData);
      socket.pause();
      const head = Buffer.concat(chunks, total);
      this.splice(socket, sniffProtocol(head), head);
    };
    socket.on('data', onData);
    socket.resume();
  }

  private splice(client: net.Socket, protocol: GatewayProtocol, head?: Buffer): void {
    const port = protocol === 'grpc' ? this.config.grpcPort : this.config.httpPort;
    const upstream = net.connect({ host: '127.0.0.1', port });
    upstream.once('error', (error) => {
      this.logger.warn(`网关转发失败（${protocol} → 127.0.0.1:${port}）：${error.message}`);
      client.destroy();
    });
    upstream.once('connect', () => {
      upstream.on('error', () => client.destroy());
      client.on('error', () => upstream.destroy());
      if (head && head.length > 0) upstream.write(head);
      client.pipe(upstream);
      upstream.pipe(client);
      client.resume();
    });
  }

  private track(socket: net.Socket): void {
    this.sockets.add(socket);
    socket.once('error', () => socket.destroy());
    socket.once('close', () => this.sockets.delete(socket));
  }
}
