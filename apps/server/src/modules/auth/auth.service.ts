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
  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    private readonly invitations: InvitationsService,
    private readonly settings: SettingsService,
  ) {}

  async login(username: string, password: string, options: { totpCode?: string; recoveryCode?: string } = {}): Promise<LoginResult> {
    const user = await this.users.findByUsername(username.trim());
    if (!user || !user.isActive) throw new UnauthorizedException('用户名或密码错误');
    const ok = await this.users.verifyPassword(user, password);
    if (!ok) throw new UnauthorizedException('用户名或密码错误');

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
      if (!passed) throw new UnauthorizedException('两步验证码不正确或已过期（恢复码只能使用一次）');
    }

    await this.users.touchLogin(user);
    return this.issueToken(user);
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

    const created = await this.users.create({
      username,
      displayName: input.displayName?.trim() || username,
      password: input.password,
      role: invitation.role,
    });
    await this.invitations.markUsed(invitation, { id: created.id, username: created.username });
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
