import { Global, Module } from '@nestjs/common';
import { NotificationService } from './notification.service';
import { NotificationController } from './notification.controller';
import { MailService } from 'src/common/mail.service';
import { PushService } from './push.service';

@Global()
@Module({
  controllers: [NotificationController],
  providers: [NotificationService, MailService, PushService],
  exports: [NotificationService, PushService],
})
export class NotificationModule {}
