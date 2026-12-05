import { Module } from '@nestjs/common';
import { PathwayController } from './pathway.controller';
import { PathwayService } from './pathway.service';
import { GuardianModule } from 'src/guardian/guardian.module';

@Module({
  imports: [GuardianModule],
  controllers: [PathwayController],
  providers: [PathwayService],
})
export class PathwayModule {}
