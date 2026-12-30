import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { UserEntity } from '../../database/entities';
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
    if (input.displayName !== undefined) user.displayName = input.displayName.trim() || user.username;
    if (input.role !== undefined) user.role = input.role;
    if (input.isActive !== undefined) user.isActive = input.isActive;
    if (input.password) user.passwordHash = await bcrypt.hash(input.password, 10);
    return this.toDto(await this.repo.save(user));
  }

  async remove(id: number): Promise<void> {
    const user = await this.findById(id);
    if (!user) throw new NotFoundException('用户不存在');
    await this.repo.remove(user);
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

  toDto(user: UserEntity): UserDto {
    return {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
      isActive: user.isActive,
      createdAt: user.createdAt?.toISOString() ?? new Date().toISOString(),
      lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    };
  }
}
