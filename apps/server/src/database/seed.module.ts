import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { InstanceEntity, InstanceGroupEntity } from './entities';
import { SeedService } from './seed.service';
import { UsersModule } from '../modules/users/users.module';
import { ProfilesModule } from '../modules/profiles/profiles.module';
import { DistributionModule } from '../modules/distribution/distribution.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([InstanceEntity, InstanceGroupEntity]),
    UsersModule,
    ProfilesModule,
    DistributionModule,
  ],
  providers: [SeedService],
})
export class SeedModule {}
