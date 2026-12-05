import { Body, Controller, Delete, Get, Param, Post, Put, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from 'src/types/enums';
import { GuardianService } from './guardian.service';
import { AcceptInviteDto, GuardianObservationDto, GuardianPermissionsDto } from './dto/guardian.dto';

/**
 * Guardian module. Patients manage the link from the phone (/guardian/me...);
 * guardians use the website (/guardian/patients...); linked therapists read
 * observations (/guardian/patient/:patientId/observations).
 */
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('guardian')
export class GuardianController {
  constructor(private readonly guardianService: GuardianService) {}

  // ─── Patient ───
  @Roles(Role.PATIENT)
  @Get('me')
  getMine(@Request() req) {
    return this.guardianService.getForPatient(req.user.id);
  }

  @Roles(Role.PATIENT)
  @Post('me/invite')
  invite(@Request() req) {
    return this.guardianService.createInvite(req.user.id);
  }

  @Roles(Role.PATIENT)
  @Put('me/permissions')
  setPermissions(@Request() req, @Body() dto: GuardianPermissionsDto) {
    return this.guardianService.setPermissions(req.user.id, dto.permissions);
  }

  @Roles(Role.PATIENT)
  @Delete('me/access')
  removeAccess(@Request() req) {
    return this.guardianService.removeAccess(req.user.id);
  }

  // ─── Guardian ───
  @Roles(Role.GUARDIAN)
  @Post('accept')
  accept(@Request() req, @Body() dto: AcceptInviteDto) {
    return this.guardianService.acceptInvite(req.user.id, dto.code);
  }

  @Roles(Role.GUARDIAN)
  @Get('patients')
  listPatients(@Request() req) {
    return this.guardianService.listPatients(req.user.id);
  }

  @Roles(Role.GUARDIAN)
  @Get('patients/:patientId')
  overview(@Request() req, @Param('patientId') patientId: string) {
    return this.guardianService.getOverview(req.user.id, patientId);
  }

  @Roles(Role.GUARDIAN)
  @Get('patients/:patientId/observations')
  myObservations(@Request() req, @Param('patientId') patientId: string) {
    return this.guardianService.listObservationsByGuardian(req.user.id, patientId);
  }

  @Roles(Role.GUARDIAN)
  @Post('patients/:patientId/observations')
  addObservation(@Request() req, @Param('patientId') patientId: string, @Body() dto: GuardianObservationDto) {
    return this.guardianService.addObservation(req.user.id, patientId, dto);
  }

  // ─── Therapist ───
  @Roles(Role.THERAPIST)
  @Get('patient/:patientId/observations')
  forTherapist(@Request() req, @Param('patientId') patientId: string) {
    return this.guardianService.getObservationsForTherapist(req.user.id, patientId);
  }
}
