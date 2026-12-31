import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash } from 'crypto';
import { UsersService } from '../users/users.service';
import { InvitationsService } from '../invitations/invitations.service';
import { SettingsService } from '../settings/settings.service';
import { generateRecoveryCodes, generateTotpSecret, normalizeRecoveryCode, otpauthUri, verifyTotp } from '../../common/totp';
import type { LoginResponse, LoginResult, RegisterRequest, TotpEnableResultDto, TotpSetupDto } from '@archipelago/shared';
import type { UserEntity } from '../../database/entities';

const TOTP_ISSUER = 'Archipelago 集控';

@Injectable()
export class AuthService {
  /** 登录失败计数（按用户名；单进程内存态，重启后清空） */
  private readonly loginFailures = new Map<string, { count: number; lockedUntil: number }>();

  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    private readonly invitations: InvitationsService,
    private readonly settings: SettingsService,
  ) {}

  async login(username: string, password: string, options: { totpCode?: string; recoveryCode?: string } = {}): Promise<LoginResult> {
    const throttleKey = username.trim().toLowerCase();
    this.assertNotLocked(throttleKey);
    const user = await this.users.findByUsername(username.trim());
    if (!user || !user.isActive) {
      this.recordLoginFailure(throttleKey);
      throw new UnauthorizedException('用户名或密码错误');
    }
    const ok = await this.users.verifyPassword(user, password);
    if (!ok) {
      this.recordLoginFailure(throttleKey);
      throw new UnauthorizedException('用户名或密码错误');
    }

    if (user.totpEnabled) {
      const totpCode = options.totpCode?.trim();
      const recoveryCode = options.recoveryCode?.trim();
      if (!totpCode && !recoveryCode) {
        return { twoFactorRequired: true };
      }
      let passed = false;
      if (totpCode && user.totpSecret && verifyTotp(user.totpSecret, totpCode)) {
        passed = true;
      }
      if (!passed && recoveryCode) {
        passed = await this.users.consumeRecoveryCode(user, recoveryCode);
      }
      if (!passed) {
        this.recordLoginFailure(throttleKey);
        throw new UnauthorizedException('两步验证码不正确或已过期（恢复码只能使用一次）');
      }
    }

    this.loginFailures.delete(throttleKey);
    await this.users.touchLogin(user);
    return this.issueToken(user);
  }

  /** 登录限速（进程内计数）：同一用户名连续失败 5 次后锁定 5 分钟，成功登录后清零 */
  private assertNotLocked(key: string): void {
    const entry = this.loginFailures.get(key);
    if (!entry) return;
    if (entry.lockedUntil > Date.now()) {
      const minutes = Math.ceil((entry.lockedUntil - Date.now()) / 60000);
      throw new UnauthorizedException(`登录失败次数过多，请 ${minutes} 分钟后再试`);
    }
    if (entry.lockedUntil > 0) this.loginFailures.delete(key);
  }

  private recordLoginFailure(key: string): void {
    const entry = this.loginFailures.get(key);
    const count = (entry?.count ?? 0) + 1;
    if (count >= 5) {
      this.loginFailures.set(key, { count: 0, lockedUntil: Date.now() + 5 * 60 * 1000 });
    } else {
      this.loginFailures.set(key, { count, lockedUntil: 0 });
    }
  }

  /** 通过成员邀请链接自助注册，成功后直接返回登录令牌 */
  async register(input: RegisterRequest): Promise<LoginResponse> {
    const token = String(input.token ?? '').trim();
    const invitation = await this.invitations.findByToken(token);
    if (!invitation) throw new BadRequestException('邀请链接无效或已被撤销');
    const status = this.invitations.statusOf(invitation);
    if (status === 'used') throw new BadRequestException('邀请链接已被使用');
    if (status === 'expired') throw new BadRequestException('邀请链接已过期，请联系管理员重新生成');

    const username = String(input.username ?? '').trim();
    if (!/^[A-Za-z0-9_.-]{3,32}$/.test(username)) {
      throw new BadRequestException('用户名需为 3–32 位字母、数字、下划线、点或短横线');
    }
    if (String(input.password ?? '').length < 6) throw new BadRequestException('密码至少 6 位');

    // 原子占用邀请：并发注册时只有一个请求能占用成功，避免同一邀请被多次使用
    const claimed = await this.invitations.claim(invitation, username);
    if (!claimed) throw new BadRequestException('邀请链接已被使用');
    let created;
    try {
      created = await this.users.create({
        username,
        displayName: input.displayName?.trim() || username,
        password: input.password,
        role: invitation.role,
      });
    } catch (error) {
      await this.invitations.releaseClaim(invitation.id);
      const message = error instanceof Error ? error.message : String(error);
      if (/已存在|占用|duplicate|unique|ER_DUP_ENTRY|SQLITE_CONSTRAINT/i.test(message)) {
        throw new BadRequestException('用户名已被占用，请换一个用户名');
      }
      throw error;
    }
    await this.invitations.setClaimedUser(invitation.id, created.id);
    const entity = await this.users.findById(created.id);
    if (!entity) throw new BadRequestException('注册失败，请重试');
    await this.users.touchLogin(entity);
    return this.issueToken(entity);
  }

  async changePassword(userId: number, oldPassword: string, newPassword: string): Promise<void> {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedException('用户不存在');
    const ok = await this.users.verifyPassword(user, oldPassword);
    if (!ok) throw new UnauthorizedException('原密码不正确');
    await this.users.update(userId, { password: newPassword });
  }

  /* ---------- 两步验证（TOTP） ---------- */

  async startTotpSetup(userId: number): Promise<TotpSetupDto> {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedException('用户不存在');
    if (user.totpEnabled) throw new BadRequestException('两步验证已启用，请先停用再重新绑定');
    const secret = generateTotpSecret();
    await this.users.setTotpPending(user.id, secret);
    return { secret, otpauthUri: otpauthUri({ issuer: TOTP_ISSUER, account: user.username, secret }) };
  }

  async enableTotp(userId: number, code: string): Promise<TotpEnableResultDto> {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedException('用户不存在');
    if (user.totpEnabled) throw new BadRequestException('两步验证已启用');
    if (!user.totpSecret) throw new BadRequestException('请先点击「开始设置」获取绑定密钥');
    if (!verifyTotp(user.totpSecret, code)) {
      throw new BadRequestException('验证码不正确，请确认手机时间是否准确后重试');
    }
    const recoveryCodes = generateRecoveryCodes();
    const hashes = recoveryCodes.map((item) => createHash('sha256').update(normalizeRecoveryCode(item), 'utf8').digest('hex'));
    await this.users.enableTotp(user.id, hashes);
    return { recoveryCodes };
  }

  async disableTotp(userId: number, password: string): Promise<void> {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedException('用户不存在');
    if (!user.totpEnabled) throw new BadRequestException('当前账号未启用两步验证');
    const ok = await this.users.verifyPassword(user, password);
    if (!ok) throw new UnauthorizedException('密码不正确');
    await this.users.disableTotp(user.id);
  }

  private async issueToken(user: UserEntity): Promise<LoginResponse> {
    const accessToken = await this.jwt.signAsync({ sub: user.id, username: user.username, role: user.role });
    return { accessToken, user: this.users.toDto(user) };
  }
}
