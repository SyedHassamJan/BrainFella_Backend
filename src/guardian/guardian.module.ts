import { Module } from '@nestjs/common';
import { MailService } from 'src/common/mail.service';
import { GuardianController } from './guardian.controller';
import { GuardianService } from './guardian.service';

@Module({
  controllers: [GuardianController],
  providers: [GuardianService, MailService],
  exports: [GuardianService],
})
export class GuardianModule {}
