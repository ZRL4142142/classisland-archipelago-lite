import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../users/users.service';
import type { LoginResponse } from '@archipelago/shared';

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
  ) {}

  async login(username: string, password: string): Promise<LoginResponse> {
    const user = await this.users.findByUsername(username.trim());
    if (!user || !user.isActive) throw new UnauthorizedException('用户名或密码错误');
    const ok = await this.users.verifyPassword(user, password);
    if (!ok) throw new UnauthorizedException('用户名或密码错误');
    await this.users.touchLogin(user);
    const accessToken = await this.jwt.signAsync({ sub: user.id, username: user.username, role: user.role });
    return { accessToken, user: this.users.toDto(user) };
  }

  async changePassword(userId: number, oldPassword: string, newPassword: string): Promise<void> {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedException('用户不存在');
    const ok = await this.users.verifyPassword(user, oldPassword);
    if (!ok) throw new UnauthorizedException('原密码不正确');
    await this.users.update(userId, { password: newPassword });
  }
}
