import {
  Body,
  Controller,
  Get,
  Param,
  ParseEnumPipe,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { CbtService } from './cbt.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Pathway, Role } from 'src/types/enums';
import { CreateExerciseDto } from './dto/create-exercise.dto';
import { CompleteExerciseDto } from './dto/complete-exercise.dto';
import { ThinkingPatternDto } from './dto/thinking-pattern.dto';
import { ActivityEntryDto } from './dto/activity-entry.dto';

@UseGuards(JwtAuthGuard)
@Controller('cbt')
export class CbtController {
  constructor(private readonly cbtService: CbtService) {}

  @Get()
  getAll(
    @Query('category') category?: string,
    @Query('difficulty') difficulty?: string,
    @Query('pathway', new ParseEnumPipe(Pathway, { optional: true })) pathway?: Pathway,
  ) {
    return this.cbtService.getAll(category, difficulty, pathway);
  }

  @Get('completions/my')
  getMyCompletions(@Request() req) {
    return this.cbtService.getMyCompletions(req.user.id);
  }

  /** Own filled-in activities, newest first (`?exerciseId=` for one activity). */
  @Roles(Role.PATIENT)
  @UseGuards(RolesGuard)
  @Get('entries/my')
  getMyEntries(@Request() req, @Query('exerciseId') exerciseId?: string) {
    return this.cbtService.getMyEntries(req.user.id, exerciseId);
  }

  /** A linked patient's filled-in activities (403 if not linked). */
  @Roles(Role.THERAPIST)
  @UseGuards(RolesGuard)
  @Get('entries/patient/:patientId')
  getPatientEntries(@Request() req, @Param('patientId') patientId: string) {
    return this.cbtService.getPatientEntries(req.user.id, patientId);
  }

  @Get(':id')
  getOne(@Param('id') id: string) {
    return this.cbtService.getOne(id);
  }

  @Roles(Role.ADMIN)
  @UseGuards(RolesGuard)
  @Post()
  create(@Body() dto: CreateExerciseDto) {
    return this.cbtService.create(dto);
  }

  /** Suggests thinking patterns for one written thought (Thought Record). Nothing is stored. */
  @Roles(Role.PATIENT)
  @UseGuards(RolesGuard)
  @Post('thinking-pattern')
  thinkingPattern(@Request() req, @Body() dto: ThinkingPatternDto) {
    return this.cbtService.spotThinkingPattern(req.user.id, dto.thought, dto.situation);
  }

  @Roles(Role.PATIENT)
  @UseGuards(RolesGuard)
  @Post(':id/complete')
  complete(
    @Param('id') id: string,
    @Request() req,
    @Body() dto: CompleteExerciseDto,
  ) {
    return this.cbtService.complete(id, req.user.id, dto);
  }

  /** Fill in a structured activity (repeatable). */
  @Roles(Role.PATIENT)
  @UseGuards(RolesGuard)
  @Post(':id/entries')
  addEntry(@Param('id') id: string, @Request() req, @Body() dto: ActivityEntryDto) {
    return this.cbtService.addEntry(req.user.id, id, dto.answers);
  }
}
