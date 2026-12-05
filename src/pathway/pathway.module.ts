import { Module } from '@nestjs/common';
import { PathwayController } from './pathway.controller';
import { PathwayService } from './pathway.service';

@Module({
  controllers: [PathwayController],
  providers: [PathwayService],
})
export class PathwayModule {}
