import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CommandEntity, CommandResultEntity, InstanceEntity, InstanceGroupEntity } from '../../database/entities';
import { CommandsService } from './commands.service';
import { CommandsController } from './commands.controller';

@Module({
  imports: [TypeOrmModule.forFeature([CommandEntity, CommandResultEntity, InstanceEntity, InstanceGroupEntity])],
  controllers: [CommandsController],
  providers: [CommandsService],
  exports: [CommandsService],
})
export class CommandsModule {}
