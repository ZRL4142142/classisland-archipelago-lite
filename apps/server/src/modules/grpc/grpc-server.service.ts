import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import * as grpc from '@grpc/grpc-js';
import { AppConfigService } from '../../config/app-config.service';
import { GrpcHandlersService } from './grpc-handlers.service';
import { serviceDefinition } from './proto';

@Injectable()
export class GrpcServerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(GrpcServerService.name);
  private server: grpc.Server | null = null;

  constructor(
    private readonly config: AppConfigService,
    private readonly handlers: GrpcHandlersService,
  ) {}

  async onModuleInit(): Promise<void> {
    const server = new grpc.Server({
      'grpc.max_receive_message_length': 32 * 1024 * 1024,
      'grpc.max_send_message_length': 32 * 1024 * 1024,
      'grpc.keepalive_time_ms': 30_000,
      'grpc.keepalive_timeout_ms': 20_000,
      'grpc.keepalive_permit_without_calls': 1,
    });

    const h = this.handlers;
    server.addService(serviceDefinition('Handshake'), {
      BeginHandshake: h.beginHandshake,
      beginHandshake: h.beginHandshake,
      CompleteHandshake: h.completeHandshake,
      completeHandshake: h.completeHandshake,
    } as any);

    server.addService(serviceDefinition('ClientRegister'), {
      Register: h.register,
      register: h.register,
      UnRegister: h.unRegister,
      unRegister: h.unRegister,
    } as any);

    server.addService(serviceDefinition('ClientCommandDeliver'), {
      ListenCommand: h.listenCommand,
      listenCommand: h.listenCommand,
    } as any);

    server.addService(serviceDefinition('ConfigUpload'), {
      UploadConfig: h.uploadConfig,
      uploadConfig: h.uploadConfig,
    } as any);

    server.addService(serviceDefinition('Audit'), {
      LogEvent: h.logEvent,
      logEvent: h.logEvent,
    } as any);

    const port = this.config.grpcPort;
    await new Promise<void>((resolve, reject) => {
      const host = this.config.internalBindHost;
      server.bindAsync(`${host}:${port}`, grpc.ServerCredentials.createInsecure(), (error, boundPort) => {
        if (error) return reject(error);
        this.logger.log(`gRPC（Cyrene MSP）服务已启动：${host}:${boundPort}`);
        resolve();
      });
    });
    this.server = server;
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.server) return;
    await new Promise<void>((resolve) => this.server!.tryShutdown(() => resolve()));
    this.server = null;
  }
}
