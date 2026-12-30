import { BadRequestException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as openpgp from 'openpgp';
import { randomBytes } from 'crypto';
import { AppSettingEntity } from '../../database/entities';
import { AppConfigService } from '../../config/app-config.service';
import type { ServerKeyInfoDto, SettingsDto } from '@archipelago/shared';

const KEY = {
  organizationName: 'organization.name',
  coreVersion: 'organization.coreVersion',
  allowUnregistered: 'organization.allowUnregisteredClients',
  httpUrl: 'server.httpUrl',
  grpcUrl: 'server.grpcUrl',
  pgpPublic: 'pgp.publicKey',
  pgpPrivate: 'pgp.privateKey',
  pgpKeyId: 'pgp.keyId',
  pgpFingerprint: 'pgp.fingerprint',
  pgpCreatedAt: 'pgp.createdAt',
  mcpApiKey: 'mcp.apiKey',
} as const;

export interface ServerKeyMaterial {
  publicKey: string;
  privateKey: string;
  keyId: string;
  fingerprint: string;
  createdAt: string;
}

@Injectable()
export class SettingsService implements OnModuleInit {
  private readonly logger = new Logger(SettingsService.name);
  private keyCache: ServerKeyMaterial | null = null;

  constructor(
    @InjectRepository(AppSettingEntity) private readonly repo: Repository<AppSettingEntity>,
    private readonly config: AppConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.ensureServerKey();
  }

  /* ---------- 通用 KV ---------- */

  async getRaw(key: string): Promise<string | null> {
    const row = await this.repo.findOne({ where: { key } });
    return row?.value ?? null;
  }

  async setRaw(key: string, value: string): Promise<void> {
    await this.repo.save({ key, value });
  }

  private async getOrDefault(key: string, fallback: string): Promise<string> {
    const value = await this.getRaw(key);
    return value === null || value === '' ? fallback : value;
  }

  /* ---------- 组织与服务器设置 ---------- */

  async getOrganizationName(): Promise<string> {
    return this.getOrDefault(KEY.organizationName, this.config.organizationName);
  }

  async getCoreVersion(): Promise<string> {
    return this.getOrDefault(KEY.coreVersion, this.config.coreVersion);
  }

  async isUnregisteredAllowed(): Promise<boolean> {
    const raw = await this.getRaw(KEY.allowUnregistered);
    if (raw === null) return this.config.allowUnregisteredClients;
    return ['1', 'true', 'yes', 'on'].includes(raw.toLowerCase());
  }

  async getHttpUrl(): Promise<string> {
    return (await this.getOrDefault(KEY.httpUrl, this.config.publicHttpUrl)).replace(/\/+$/, '');
  }

  async getGrpcUrl(): Promise<string> {
    return (await this.getOrDefault(KEY.grpcUrl, this.config.publicGrpcUrl)).replace(/\/+$/, '');
  }

  async updateSettings(patch: {
    organizationName?: string;
    coreVersion?: string;
    allowUnregisteredClients?: boolean;
    httpUrl?: string;
    grpcUrl?: string;
  }): Promise<void> {
    if (patch.organizationName !== undefined) await this.setRaw(KEY.organizationName, patch.organizationName.trim());
    if (patch.coreVersion !== undefined) {
      if (!/^\d+(\.\d+){1,3}$/.test(patch.coreVersion.trim())) {
        throw new BadRequestException('核心版本格式应为 2.0.0.0 这样的四段版本号');
      }
      await this.setRaw(KEY.coreVersion, patch.coreVersion.trim());
    }
    if (patch.allowUnregisteredClients !== undefined) {
      await this.setRaw(KEY.allowUnregistered, patch.allowUnregisteredClients ? 'true' : 'false');
    }
    if (patch.httpUrl !== undefined) await this.setRaw(KEY.httpUrl, patch.httpUrl.trim().replace(/\/+$/, ''));
    if (patch.grpcUrl !== undefined) await this.setRaw(KEY.grpcUrl, patch.grpcUrl.trim().replace(/\/+$/, ''));
  }

  /* ---------- 服务端 PGP 密钥 ---------- */

  async ensureServerKey(): Promise<ServerKeyMaterial> {
    const existing = await this.loadKeyMaterial();
    if (existing) {
      this.keyCache = existing;
      return existing;
    }
    this.logger.log('未找到服务端 PGP 密钥，正在生成（RSA 4096）…');
    const material = await this.generateKeyMaterial();
    await this.setRaw(KEY.pgpPublic, material.publicKey);
    await this.setRaw(KEY.pgpPrivate, material.privateKey);
    await this.setRaw(KEY.pgpKeyId, material.keyId);
    await this.setRaw(KEY.pgpFingerprint, material.fingerprint);
    await this.setRaw(KEY.pgpCreatedAt, material.createdAt);
    this.keyCache = material;
    this.logger.log(`服务端 PGP 密钥已生成：KeyId=${material.keyId}`);
    return material;
  }

  private async loadKeyMaterial(): Promise<ServerKeyMaterial | null> {
    const [publicKey, privateKey, keyId, fingerprint, createdAt] = await Promise.all([
      this.getRaw(KEY.pgpPublic),
      this.getRaw(KEY.pgpPrivate),
      this.getRaw(KEY.pgpKeyId),
      this.getRaw(KEY.pgpFingerprint),
      this.getRaw(KEY.pgpCreatedAt),
    ]);
    if (!publicKey || !privateKey || !keyId) return null;
    return {
      publicKey,
      privateKey,
      keyId,
      fingerprint: fingerprint ?? '',
      createdAt: createdAt ?? new Date().toISOString(),
    };
  }

  private async generateKeyMaterial(): Promise<ServerKeyMaterial> {
    const organizationName = await this.getOrganizationName();
    const passphrase = this.config.pgpPassphrase || undefined;
    const { privateKey, publicKey } = await openpgp.generateKey({
      type: 'rsa',
      rsaBits: 4096,
      userIDs: [{ name: `Archipelago 集控 - ${organizationName}`, email: 'classisland-archipelago@localhost' }],
      passphrase,
      format: 'armored',
    });
    const key = await openpgp.readKey({ armoredKey: publicKey });
    return {
      publicKey,
      privateKey,
      keyId: key.getKeyID().toHex().toUpperCase(),
      fingerprint: key.getFingerprint().toUpperCase(),
      createdAt: new Date().toISOString(),
    };
  }

  async getServerKey(): Promise<ServerKeyMaterial> {
    if (this.keyCache) return this.keyCache;
    return this.ensureServerKey();
  }

  async regenerateServerKey(): Promise<ServerKeyMaterial> {
    const material = await this.generateKeyMaterial();
    await this.setRaw(KEY.pgpPublic, material.publicKey);
    await this.setRaw(KEY.pgpPrivate, material.privateKey);
    await this.setRaw(KEY.pgpKeyId, material.keyId);
    await this.setRaw(KEY.pgpFingerprint, material.fingerprint);
    await this.setRaw(KEY.pgpCreatedAt, material.createdAt);
    this.keyCache = material;
    this.logger.warn(`服务端 PGP 密钥已重新生成：KeyId=${material.keyId}，所有客户端需要重新加入集控`);
    return material;
  }

  /* ---------- MCP 访问令牌 ---------- */

  /** 获取（必要时生成）MCP 服务器的长期访问令牌 */
  async getMcpApiKey(): Promise<string> {
    const existing = await this.getRaw(KEY.mcpApiKey);
    if (existing) return existing;
    return this.regenerateMcpApiKey();
  }

  async regenerateMcpApiKey(): Promise<string> {
    const apiKey = `cimcp_${randomBytes(24).toString('hex')}`;
    await this.setRaw(KEY.mcpApiKey, apiKey);
    this.logger.log('已生成新的 MCP 访问令牌');
    return apiKey;
  }

  /** 用服务端私钥解密客户端发来的 PGP 挑战令牌 */
  async decryptChallenge(armoredMessage: string): Promise<string> {
    const material = await this.getServerKey();
    let privateKey = await openpgp.readPrivateKey({ armoredKey: material.privateKey });
    const passphrase = this.config.pgpPassphrase;
    if (passphrase) {
      privateKey = await openpgp.decryptKey({ privateKey, passphrase });
    }
    const message = await openpgp.readMessage({ armoredMessage });
    const { data } = await openpgp.decrypt({ message, decryptionKeys: privateKey, format: 'utf8' });
    return typeof data === 'string' ? data : new TextDecoder().decode(data as Uint8Array);
  }

  /* ---------- DTO ---------- */

  async getServerKeyInfo(): Promise<ServerKeyInfoDto> {
    const material = await this.getServerKey();
    return {
      keyId: material.keyId,
      fingerprint: material.fingerprint,
      publicKey: material.publicKey,
      createdAt: material.createdAt,
    };
  }

  async getSettingsDto(classIdentity = ''): Promise<SettingsDto> {
    const [organizationName, coreVersion, allowUnregisteredClients, httpUrl, grpcUrl, serverKey] = await Promise.all([
      this.getOrganizationName(),
      this.getCoreVersion(),
      this.isUnregisteredAllowed(),
      this.getHttpUrl(),
      this.getGrpcUrl(),
      this.getServerKeyInfo(),
    ]);
    return {
      organizationName,
      coreVersion,
      protocolName: this.config.protocolName,
      protocolVersion: this.config.protocolVersion,
      allowUnregisteredClients,
      httpUrl,
      grpcUrl,
      serverKey,
      preset: {
        ManagementServerKind: 1,
        ManagementServer: httpUrl,
        ManagementServerGrpc: grpcUrl,
        ManifestUrlTemplate: '',
        ClassIdentity: classIdentity,
      },
    };
  }
}
