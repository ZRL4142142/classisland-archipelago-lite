import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as path from 'path';

@Injectable()
export class AppConfigService {
  constructor(private readonly config: ConfigService) {}

  private get<T = string>(key: string, fallback: T): T {
    const raw = this.config.get<string>(key);
    if (raw === undefined || raw === null || raw === '') return fallback;
    return raw as unknown as T;
  }

  private num(key: string, fallback: number): number {
    const raw = this.config.get<string>(key);
    const n = raw === undefined ? NaN : Number(raw);
    return Number.isFinite(n) ? n : fallback;
  }

  private bool(key: string, fallback: boolean): boolean {
    const raw = this.config.get<string>(key);
    if (raw === undefined || raw === '') return fallback;
    return ['1', 'true', 'yes', 'on'].includes(String(raw).toLowerCase());
  }

  get httpPort(): number {
    return this.num('HTTP_PORT', 50050);
  }
  get grpcPort(): number {
    return this.num('GRPC_PORT', 50051);
  }

  /* ---------- 单端口网关 ---------- */

  /** 对外单端口：同一端口按协议分流 HTTP/1.1（Web）与 h2c（gRPC）；0 表示关闭网关 */
  get gatewayPort(): number {
    return this.num('GATEWAY_PORT', 21196);
  }
  get gatewayBindHost(): string {
    return this.get('GATEWAY_BIND', '0.0.0.0');
  }
  /** 网关开启时，HTTP / gRPC 默认只监听回环，由网关统一对外；关闭时监听所有网卡 */
  get internalBindHost(): string {
    return this.get('INTERNAL_BIND', this.gatewayPort > 0 ? '127.0.0.1' : '0.0.0.0');
  }
  /** 网关开启时对外只有一个端口，客户端地址默认指向它 */
  get externalPort(): number {
    return this.gatewayPort > 0 ? this.gatewayPort : this.httpPort;
  }
  get gatewayTlsCert(): string {
    return this.get('GATEWAY_TLS_CERT', '');
  }
  get gatewayTlsKey(): string {
    return this.get('GATEWAY_TLS_KEY', '');
  }

  get publicHttpUrl(): string {
    return this.get('PUBLIC_HTTP_URL', `http://127.0.0.1:${this.externalPort}`).replace(/\/+$/, '');
  }
  get publicGrpcUrl(): string {
    return this.get('PUBLIC_GRPC_URL', `http://127.0.0.1:${this.gatewayPort > 0 ? this.gatewayPort : this.grpcPort}`).replace(/\/+$/, '');
  }

  /* ---------- 数据库 ---------- */

  /** 数据库方言：显式 DB_TYPE 优先；未设置时，配置了 DB_HOST 即 MySQL，否则默认 SQLite（零配置可跑） */
  get dbType(): 'mysql' | 'sqlite' {
    const raw = String(this.config.get<string>('DB_TYPE') ?? '').trim().toLowerCase();
    if (raw === 'mysql' || raw === 'mariadb') return 'mysql';
    if (raw === 'sqlite' || raw === 'sqlite3') return 'sqlite';
    const host = String(this.config.get<string>('DB_HOST') ?? '').trim();
    return host ? 'mysql' : 'sqlite';
  }
  get sqlitePath(): string {
    const raw = this.get('SQLITE_PATH', 'data/archipelago.db');
    return path.isAbsolute(raw) ? raw : path.resolve(process.cwd(), raw);
  }

  get db() {
    return {
      host: this.get('DB_HOST', '127.0.0.1'),
      port: this.num('DB_PORT', 3306),
      username: this.get('DB_USER', 'root'),
      password: this.get('DB_PASSWORD', ''),
      database: this.get('DB_NAME', 'archipelago'),
      synchronize: this.bool('DB_SYNC', true),
      logging: this.bool('DB_LOGGING', false),
    };
  }

  get jwtSecret(): string {
    return this.get('JWT_SECRET', 'classisland-archipelago-dev-secret');
  }
  get jwtExpiresIn(): string {
    return this.get('JWT_EXPIRES_IN', '12h');
  }

  get pgpPassphrase(): string {
    return this.get('PGP_KEY_PASSPHRASE', '');
  }

  get adminUsername(): string {
    return this.get('ADMIN_USERNAME', 'admin');
  }
  get adminPassword(): string {
    return this.get('ADMIN_PASSWORD', 'admin12345');
  }

  get organizationName(): string {
    return this.get('ORGANIZATION_NAME', '示例学校');
  }
  get coreVersion(): string {
    return this.get('CORE_VERSION', '2.0.0.0');
  }
  get allowUnregisteredClients(): boolean {
    return this.bool('ALLOW_UNREGISTERED_CLIENTS', true);
  }
  get protocolName(): string {
    return this.get('PROTOCOL_NAME', 'Cyrene_MSP');
  }
  get protocolVersion(): string {
    return this.get('PROTOCOL_VERSION', '2.0.0.0');
  }
  get sessionIdleTimeoutSeconds(): number {
    return this.num('SESSION_IDLE_TIMEOUT_SECONDS', 90);
  }
  get seedDemo(): boolean {
    return this.bool('SEED_DEMO', false);
  }
  get corsOrigins(): string {
    return this.get('CORS_ORIGINS', '*');
  }
}
