import { Module } from '@nestjs/common';
import { CbtService } from './cbt.service';
import { CbtController } from './cbt.controller';
import { ErpService } from './erp.service';
import { ErpController } from './erp.controller';

@Module({
  controllers: [CbtController, ErpController],
  providers: [CbtService, ErpService],
})
export class CbtModule {}
