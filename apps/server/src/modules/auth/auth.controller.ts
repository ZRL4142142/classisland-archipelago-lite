import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { IsString, MinLength } from 'class-validator';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { Public } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { UserEntity } from '../../database/entities';

class LoginDto {
  @IsString() username!: string;
  @IsString() password!: string;
}

class ChangePasswordDto {
  @IsString() oldPassword!: string;
  @IsString() @MinLength(6) newPassword!: string;
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly users: UsersService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  login(@Body() body: LoginDto) {
    return this.auth.login(body.username, body.password);
  }

  @Get('me')
  me(@CurrentUser() user: UserEntity) {
    return this.users.toDto(user);
  }

  @Post('password')
  @HttpCode(204)
  async changePassword(@CurrentUser() user: UserEntity, @Body() body: ChangePasswordDto) {
    await this.auth.changePassword(user.id, body.oldPassword, body.newPassword);
  }
}
