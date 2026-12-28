import { Body, Controller, Get, Param, ParseEnumPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { ActivePathwayPipe } from 'src/common/scope';
import { Pathway, Role } from 'src/types/enums';
import { PathwayService } from './pathway.service';
import { ReviewPathwayDto, SubmitPathwayDto } from './dto/submit-pathway.dto';

const pathwayPipe = new ActivePathwayPipe();

/**
 * Disorder-specific support pathways (OCD and bipolar-related concerns): fixed
 * guided questions → rule-based next step → source-labelled summary.
 * Screening support only, never a diagnosis.
 */
@UseGuards(JwtAuthGuard)
@Controller('pathway')
export class PathwayController {
  constructor(private readonly pathwayService: PathwayService) {}

  // Static segments first so they are not taken as a :pathway.
  @Roles(Role.PATIENT)
  @UseGuards(RolesGuard)
  @Get('assessments/my')
  getMine(@Request() req, @Query('pathway', new ParseEnumPipe(Pathway, { optional: true })) pathway?: Pathway) {
    return this.pathwayService.getMyAssessments(req.user.id, pathway);
  }

  @Roles(Role.PATIENT)
  @UseGuards(RolesGuard)
  @Get('assessments/:id/summary')
  getMySummary(@Request() req, @Param('id') id: string) {
    return this.pathwayService.getMySummary(req.user.id, id);
  }

  @Roles(Role.THERAPIST)
  @UseGuards(RolesGuard)
  @Get('patient/:patientId/assessments')
  getPatientAssessments(@Request() req, @Param('patientId') patientId: string) {
    return this.pathwayService.getPatientAssessments(req.user.id, patientId);
  }

  @Roles(Role.THERAPIST)
  @UseGuards(RolesGuard)
  @Get('patient/:patientId/assessments/:id/summary')
  getPatientSummary(@Request() req, @Param('patientId') patientId: string, @Param('id') id: string) {
    return this.pathwayService.getPatientSummary(req.user.id, patientId, id);
  }

  @Roles(Role.THERAPIST)
  @UseGuards(RolesGuard)
  @Patch('patient/:patientId/assessments/:id/review')
  review(@Request() req, @Param('patientId') patientId: string, @Param('id') id: string, @Body() dto: ReviewPathwayDto) {
    return this.pathwayService.reviewAssessment(req.user.id, patientId, id, dto.note);
  }

  /** The fixed questions for a pathway (same for everyone; also used for the clinician review pack). */
  @Get(':pathway')
  getDefinition(@Param('pathway', pathwayPipe) pathway: Pathway) {
    return this.pathwayService.getDefinition(pathway);
  }

  @Roles(Role.PATIENT)
  @UseGuards(RolesGuard)
  @Post(':pathway/assessments')
  submit(@Request() req, @Param('pathway', pathwayPipe) pathway: Pathway, @Body() dto: SubmitPathwayDto) {
    return this.pathwayService.submit(req.user.id, pathway, dto.answers, dto.assisted ? 'PATIENT_ASSISTED_ENTRY' : 'PATIENT_REPORTED');
  }
}
