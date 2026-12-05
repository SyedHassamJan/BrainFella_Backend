import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { NotificationService } from 'src/notification/notification.service';
import { containsCrisisKeywords } from 'src/common/crisis';
import { assertTherapistPatientLink } from 'src/common/patient-access';
import { Pathway } from 'src/types/enums';
import { ActivityField, cleanActivityAnswers } from './activity-fields';
import { CreateExerciseDto } from './dto/create-exercise.dto';
import { CompleteExerciseDto } from './dto/complete-exercise.dto';

@Injectable()
export class CbtService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationService: NotificationService,
  ) {}

  async getAll(category?: string, difficulty?: string, pathway?: Pathway) {
    return this.prisma.cbtExercise.findMany({
      where: {
        isActive: true,
        ...(category ? { category } : {}),
        ...(difficulty ? { difficulty } : {}),
        ...(pathway ? { pathway } : {}),
      },
      orderBy: pathway ? { createdAt: 'asc' } : { createdAt: 'desc' },
    });
  }

  async getOne(id: string) {
    const exercise = await this.prisma.cbtExercise.findUnique({
      where: { id },
    });
    if (!exercise) throw new NotFoundException('Exercise not found');
    return exercise;
  }

  async create(dto: CreateExerciseDto) {
    return this.prisma.cbtExercise.create({ data: dto });
  }

  async complete(exerciseId: string, userId: string, dto: CompleteExerciseDto) {
    const exercise = await this.prisma.cbtExercise.findUnique({
      where: { id: exerciseId },
    });
    if (!exercise) throw new NotFoundException('Exercise not found');

    const existing = await this.prisma.exerciseCompletion.findUnique({
      where: { userId_exerciseId: { userId, exerciseId } },
    });
    if (existing)
      throw new ConflictException('You have already completed this exercise');

    return this.prisma.exerciseCompletion.create({
      data: { userId, exerciseId, ...dto },
    });
  }

  async getMyCompletions(userId: string) {
    return this.prisma.exerciseCompletion.findMany({
      where: { userId },
      include: { exercise: true },
      orderBy: { completedAt: 'desc' },
    });
  }

  // ---- Structured, repeatable activities (pathway CBT)

  /**
   * Saves one filled-in activity. Unlike `complete`, an activity can be filled
   * in as often as the patient likes. Free text goes through the shared crisis
   * check, like journal, chat and mood notes.
   */
  async addEntry(userId: string, exerciseId: string, rawAnswers: unknown) {
    const exercise = await this.prisma.cbtExercise.findFirst({ where: { id: exerciseId, isActive: true } });
    if (!exercise) throw new NotFoundException('Exercise not found');
    if (!exercise.fields) throw new BadRequestException('This exercise has no form to fill in');

    let clean: ReturnType<typeof cleanActivityAnswers>;
    try {
      clean = cleanActivityAnswers(exercise.fields as unknown as ActivityField[], rawAnswers);
    } catch (message) {
      throw new BadRequestException(String(message));
    }
    const isCrisis = clean.texts.some((t) => containsCrisisKeywords(t));
    const entry = await this.prisma.activityEntry.create({
      data: { userId, exerciseId, answers: clean.answers, isCrisis },
    });
    if (isCrisis) await this.raiseCrisis(userId);
    return { ...entry, ...(isCrisis && { crisisSupport: CRISIS_SUPPORT }) };
  }

  getMyEntries(userId: string, exerciseId?: string) {
    return this.prisma.activityEntry.findMany({
      where: { userId, ...(exerciseId && { exerciseId }) },
      include: { exercise: { select: { id: true, title: true, pathway: true, fields: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async getPatientEntries(therapistId: string, patientId: string) {
    await assertTherapistPatientLink(this.prisma, therapistId, patientId);
    return this.getMyEntries(patientId);
  }

  async raiseCrisis(userId: string) {
    await this.notificationService.createNotification(
      userId,
      'Support is available',
      'We noticed you may be going through a very difficult time. Please reach out to our helpline: Umang 0317-4288665 or book a session with a therapist.',
      'CRISIS_DETECTED',
    );
    await this.notificationService.notifyLinkedTherapistsOfCrisis(userId, 'activity');
  }
}

export const CRISIS_SUPPORT =
  'We noticed you may be going through a very difficult time. You are not alone. Please reach out to the Umang helpline now: 0317-4288665, or book a session with a therapist on BrainHealth.';
