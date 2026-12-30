import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { InstanceVersionEntity } from '../../database/entities';
import { VersionsService } from './versions.service';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([InstanceVersionEntity])],
  providers: [VersionsService],
  exports: [VersionsService],
})
export class VersionsModule {}
