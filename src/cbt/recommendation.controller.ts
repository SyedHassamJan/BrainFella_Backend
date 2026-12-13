import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from 'src/types/enums';
import { RecommendationService } from './recommendation.service';
import { ReviewRecommendationDto } from './dto/review-recommendation.dto';

/** Rule-based CBT exercise suggestions and their clinician review. */
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('cbt/recommendations')
export class RecommendationController {
  constructor(private readonly recommendations: RecommendationService) {}

  @Roles(Role.PATIENT)
  @Get('my')
  getMine(@Request() req) {
    return this.recommendations.getMine(req.user.id);
  }

  /** The rule table itself, for clinicians checking the mapping. */
  @Roles(Role.THERAPIST, Role.ADMIN)
  @Get('rules')
  rules() {
    return this.recommendations.listRules();
  }

  @Roles(Role.THERAPIST)
  @Get('patient/:patientId')
  getForPatient(@Request() req, @Param('patientId', ParseUUIDPipe) patientId: string) {
    return this.recommendations.getForPatient(req.user.id, patientId);
  }

  @Roles(Role.THERAPIST)
  @Patch('patient/:patientId/:id/review')
  review(
    @Request() req,
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewRecommendationDto,
  ) {
    return this.recommendations.review(req.user.id, patientId, id, dto.decision, dto.note);
  }
}
