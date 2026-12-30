import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { InstanceEntity } from '../../database/entities';
import { PushService } from './push.service';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([InstanceEntity])],
  providers: [PushService],
  exports: [PushService],
})
export class PushModule {}
