import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { createHash } from 'crypto';
import { UserEntity } from '../../database/entities';
import { normalizeRecoveryCode } from '../../common/totp';
import type { UserDto, UserRole } from '@archipelago/shared';

export interface CreateUserInput {
  username: string;
  displayName?: string;
  password: string;
  role: UserRole;
  isActive?: boolean;
}

export interface UpdateUserInput {
  displayName?: string;
  role?: UserRole;
  isActive?: boolean;
  password?: string;
}

@Injectable()
export class UsersService {
  constructor(@InjectRepository(UserEntity) private readonly repo: Repository<UserEntity>) {}

  findById(id: number): Promise<UserEntity | null> {
    return this.repo.findOne({ where: { id } });
  }

  findByUsername(username: string): Promise<UserEntity | null> {
    return this.repo.findOne({ where: { username } });
  }

  async list(): Promise<UserDto[]> {
    const users = await this.repo.find({ order: { id: 'ASC' } });
    return users.map((u) => this.toDto(u));
  }

  async create(input: CreateUserInput): Promise<UserDto> {
    const username = input.username.trim();
    if (!username) throw new BadRequestException('用户名不能为空');
    const exists = await this.findByUsername(username);
    if (exists) throw new BadRequestException('用户名已存在');
    const user = this.repo.create({
      username,
      displayName: input.displayName?.trim() || username,
      passwordHash: await bcrypt.hash(input.password, 10),
      role: input.role,
      isActive: input.isActive ?? true,
      lastLoginAt: null,
    });
    return this.toDto(await this.repo.save(user));
  }

  async update(id: number, input: UpdateUserInput): Promise<UserDto> {
    const user = await this.findById(id);
    if (!user) throw new NotFoundException('用户不存在');
    const wasActiveAdmin = user.role === 'admin' && user.isActive;
    const nextRole = input.role ?? user.role;
    const nextActive = input.isActive ?? user.isActive;
    if (wasActiveAdmin && (nextRole !== 'admin' || !nextActive)) {
      await this.assertAnotherActiveAdmin();
    }
    if (input.displayName !== undefined) user.displayName = input.displayName.trim() || user.username;
    if (input.role !== undefined) user.role = input.role;
    if (input.isActive !== undefined) user.isActive = input.isActive;
    if (input.password) user.passwordHash = await bcrypt.hash(input.password, 10);
    return this.toDto(await this.repo.save(user));
  }

  async remove(id: number): Promise<void> {
    const user = await this.findById(id);
    if (!user) throw new NotFoundException('用户不存在');
    if (user.role === 'admin' && user.isActive) {
      await this.assertAnotherActiveAdmin();
    }
    await this.repo.remove(user);
  }

  /** 至少保留一个启用状态的管理员，避免把控制台锁死 */
  private async assertAnotherActiveAdmin(): Promise<void> {
    const activeAdmins = await this.repo.count({ where: { role: 'admin', isActive: true } });
    if (activeAdmins <= 1) throw new BadRequestException('至少需要保留一个启用状态的管理员账号');
  }

  async verifyPassword(user: UserEntity, password: string): Promise<boolean> {
    return bcrypt.compare(password, user.passwordHash);
  }

  async touchLogin(user: UserEntity): Promise<void> {
    user.lastLoginAt = new Date();
    await this.repo.save(user);
  }

  async count(): Promise<number> {
    return this.repo.count();
  }

  /* ---------- 两步验证（TOTP） ---------- */

  /** 写入待确认的 TOTP 密钥（尚未启用） */
  async setTotpPending(id: number, secret: string): Promise<void> {
    const user = await this.findById(id);
    if (!user) throw new NotFoundException('用户不存在');
    user.totpSecret = secret;
    user.totpEnabled = false;
    user.totpRecoveryCodes = null;
    await this.repo.save(user);
  }

  /** 启用两步验证并保存恢复码哈希 */
  async enableTotp(id: number, recoveryCodeHashes: string[]): Promise<void> {
    const user = await this.findById(id);
    if (!user) throw new NotFoundException('用户不存在');
    user.totpEnabled = true;
    user.totpRecoveryCodes = JSON.stringify(recoveryCodeHashes);
    await this.repo.save(user);
  }

  /** 关闭两步验证并清空密钥与恢复码 */
  async disableTotp(id: number): Promise<void> {
    const user = await this.findById(id);
    if (!user) throw new NotFoundException('用户不存在');
    user.totpEnabled = false;
    user.totpSecret = null;
    user.totpRecoveryCodes = null;
    await this.repo.save(user);
  }

  /** 消耗一枚恢复码：命中则移除该恢复码并返回 true */
  async consumeRecoveryCode(user: UserEntity, code: string): Promise<boolean> {
    if (!user.totpEnabled || !user.totpRecoveryCodes) return false;
    const normalized = normalizeRecoveryCode(code);
    if (!normalized) return false;
    let hashes: string[];
    try {
      const parsed = JSON.parse(user.totpRecoveryCodes) as unknown;
      if (!Array.isArray(parsed)) return false;
      hashes = parsed.map((item) => String(item));
    } catch {
      return false;
    }
    const hash = createHash('sha256').update(normalized, 'utf8').digest('hex');
    const index = hashes.indexOf(hash);
    if (index === -1) return false;
    const original = user.totpRecoveryCodes;
    hashes.splice(index, 1);
    const next = hashes.length > 0 ? JSON.stringify(hashes) : null;
    // 条件更新：只有数据库中的恢复码列表与读取时一致才写入，避免并发请求重复消费同一枚恢复码
    const result = await this.repo
      .createQueryBuilder()
      .update(UserEntity)
      .set({ totpRecoveryCodes: next })
      .where('id = :id', { id: user.id })
      .andWhere('totpRecoveryCodes = :old', { old: original })
      .execute();
    if ((result.affected ?? 0) !== 1) return false;
    user.totpRecoveryCodes = next;
    return true;
  }

  toDto(user: UserEntity): UserDto {
    return {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
      isActive: user.isActive,
      totpEnabled: Boolean(user.totpEnabled),
      createdAt: user.createdAt?.toISOString() ?? new Date().toISOString(),
      lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    };
  }
}
