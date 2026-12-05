import { Controller, Get, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from 'src/types/enums';
import { AuditService } from './audit.service';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  /** The patient's sharing history (consents) and who accessed their records. */
  @Roles(Role.PATIENT)
  @Get('privacy/my')
  mine(@Request() req) {
    return this.auditService.getMyPrivacy(req.user.id);
  }

  @Roles(Role.ADMIN)
  @Get('admin/audit-logs')
  all(@Query('patientId') patientId?: string, @Query('actorId') actorId?: string, @Query('limit') limit?: string) {
    return this.auditService.getLogs({ subjectUserId: patientId, actorId, limit: limit ? Number(limit) || undefined : undefined });
  }
}
