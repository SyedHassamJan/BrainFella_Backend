import {
  Body,
  Delete,
  Post,
  Controller,
  Get,
  Patch,
  Param,
  Request,
  UseGuards,
} from '@nestjs/common';
import { NotificationService } from './notification.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth/jwt-auth.guard';
import { PushService } from './push.service';
import { PushTokenDto } from './dto/push-token.dto';

@UseGuards(JwtAuthGuard)
@Controller('notification')
export class NotificationController {
  constructor(
    private readonly notificationService: NotificationService,
    private readonly push: PushService,
  ) {}

  /** Registers this phone for push notifications (mobile app, after sign-in). */
  @Post('push-token')
  registerPushToken(@Request() req, @Body() dto: PushTokenDto) {
    return this.push.register(req.user.id, dto.token, dto.platform ?? 'android');
  }

  /** Stops pushes to this phone (called on sign-out). */
  @Delete('push-token')
  unregisterPushToken(@Request() req, @Body() dto: PushTokenDto) {
    return this.push.unregister(req.user.id, dto.token);
  }

  @Get('my')
  getMyNotifications(@Request() req) {
    return this.notificationService.getMyNotifications(req.user.id);
  }

  @Patch(':id/read')
  markAsRead(@Param('id') id: string, @Request() req) {
    return this.notificationService.markAsRead(id, req.user.id);
  }
}
