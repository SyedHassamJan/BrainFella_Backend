import { Module } from '@nestjs/common';
import { CbtService } from './cbt.service';
import { CbtController } from './cbt.controller';
import { ErpService } from './erp.service';
import { ErpController } from './erp.controller';
import { RecommendationController } from './recommendation.controller';
import { RecommendationService } from './recommendation.service';

@Module({
  controllers: [RecommendationController, CbtController, ErpController],
  providers: [CbtService, ErpService, RecommendationService],
})
export class CbtModule {}
