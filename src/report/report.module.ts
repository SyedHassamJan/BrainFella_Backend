import { Module } from '@nestjs/common';
import { ReportService } from './report.service';
import { ReportController } from './report.controller';
import { MailService } from 'src/common/mail.service';

@Module({
  controllers: [ReportController],
  providers: [ReportService, MailService],
})
export class ReportModule {}
