import './load-env';
import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import * as express from 'express';
import * as fs from 'fs';
import * as path from 'path';
import { AppModule } from './app.module';
import { AppConfigService } from './config/app-config.service';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { GatewayService } from './modules/gateway/gateway.service';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['log', 'error', 'warn'],
  });
  const config = app.get(AppConfigService);

  // 集控文件、MCP 与 Excel 导入（base64 约 1.34 倍膨胀）需要更大的请求体：
  // JSON 上限 16 MB，可容纳 8 MB 的 .xlsx（base64 后约 10.7 MB）
  app.useBodyParser('json', { limit: '16mb' });
  app.useBodyParser('urlencoded', { limit: '16mb', extended: true });

  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableCors({
    origin: config.corsOrigins === '*' ? true : config.corsOrigins.split(',').map((o) => o.trim()),
    credentials: true,
  });
  app.enableShutdownHooks();

  await app.init();

  // 托管前端构建产物（apps/web/dist），并为 SPA 路由回退到 index.html
  const webDist = [
    path.resolve(__dirname, '../../web/dist'),
    path.resolve(__dirname, '../../../apps/web/dist'),
    path.resolve(process.cwd(), 'apps/web/dist'),
    path.resolve(process.cwd(), '../web/dist'),
  ].find((candidate) => fs.existsSync(path.join(candidate, 'index.html')));

  if (webDist) {
    const expressApp = app.getHttpAdapter().getInstance();
    expressApp.use(express.static(webDist, { index: false }));
    expressApp.use((req: express.Request, res: express.Response, next: express.NextFunction) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
      res.sendFile(path.join(webDist, 'index.html'));
    });
    logger.log(`已托管前端构建产物：${webDist}`);
  } else {
    logger.warn('未找到前端构建产物（apps/web/dist），仅提供 API 与 gRPC 服务');
  }

  await app.listen(config.httpPort, config.internalBindHost);
  logger.log(`HTTP 服务已启动：http://${config.internalBindHost}:${config.httpPort}（API 前缀 /api/v1）`);
  logger.log(
    config.dbType === 'sqlite'
      ? `数据库：SQLite（${config.sqlitePath}）`
      : `数据库：MySQL（${config.db.host}:${config.db.port}/${config.db.database}）`,
  );

  // 单端口网关：在 HTTP 服务就绪后启动，把 Web 与 gRPC 收敛到同一个对外端口
  const gateway = app.get(GatewayService);
  await gateway.start();
  if (gateway.enabled) {
    logger.log(`对外入口（Web + gRPC 单端口）：http://${config.gatewayBindHost}:${config.gatewayPort}`);
  }
}

bootstrap().catch((error) => {
  // eslint-disable-next-line no-console
  console.error('启动失败：', error);
  process.exit(1);
});
