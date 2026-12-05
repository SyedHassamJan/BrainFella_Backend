import { Body, Controller, Get, Param, Post, Put, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from 'src/types/enums';
import { ErpService } from './erp.service';
import { ErpPlanDto, ErpProgressDto } from './dto/erp-plan.dto';

@UseGuards(JwtAuthGuard)
@Controller('erp')
export class ErpController {
  constructor(private readonly erp: ErpService) {}

  /** The patient's active plans, with their recorded practice. */
  @Roles(Role.PATIENT)
  @UseGuards(RolesGuard)
  @Get('my')
  getMine(@Request() req) {
    return this.erp.getMyPlans(req.user.id);
  }

  @Roles(Role.PATIENT)
  @UseGuards(RolesGuard)
  @Post(':planId/progress')
  addProgress(@Request() req, @Param('planId') planId: string, @Body() dto: ErpProgressDto) {
    return this.erp.addProgress(req.user.id, planId, dto);
  }

  @Roles(Role.THERAPIST)
  @UseGuards(RolesGuard)
  @Get('patient/:patientId')
  getPatientPlans(@Request() req, @Param('patientId') patientId: string) {
    return this.erp.getPatientPlans(req.user.id, patientId);
  }

  /** Written by a linked therapist only; the app never designs exposure tasks. */
  @Roles(Role.THERAPIST)
  @UseGuards(RolesGuard)
  @Post('patient/:patientId')
  create(@Request() req, @Param('patientId') patientId: string, @Body() dto: ErpPlanDto) {
    return this.erp.create(req.user.id, patientId, dto);
  }

  @Roles(Role.THERAPIST)
  @UseGuards(RolesGuard)
  @Put(':planId')
  update(@Request() req, @Param('planId') planId: string, @Body() dto: ErpPlanDto) {
    return this.erp.update(req.user.id, planId, dto);
  }
}
