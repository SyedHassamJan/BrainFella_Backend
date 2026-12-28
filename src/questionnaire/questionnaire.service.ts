import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { NotificationService } from 'src/notification/notification.service';
import { assertTherapistPatientLink } from 'src/common/patient-access';
import { QuestionnaireType } from 'src/types/enums';
import { INSTRUMENTS, SCORING_VERSION } from './instruments';
import { ACTIVE_QUESTIONNAIRES } from 'src/common/scope';
import { interpret } from './interpretation';
import { scoreQuestionnaire, validateAnswers } from './scoring';

const DISCLAIMER =
  'This is a screening result, not a medical diagnosis. Please speak with a qualified professional about your results.';
const CRISIS_MESSAGE =
  'Your answers suggest you may be having thoughts of self-harm. You are not alone — please reach out to the Umang helpline now: 0317-4288665, or book a session with a therapist on BrainHealth.';

@Injectable()
export class QuestionnaireService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationService: NotificationService,
  ) {}

  getDefinition(type: QuestionnaireType) {
    return INSTRUMENTS[type];
  }

  async submit(userId: string, type: QuestionnaireType, answers: number[], assisted = false) {
    const error = validateAnswers(type, answers);
    if (error) throw new BadRequestException(error);

    const { score, severityLabel, subscores, crisisFlag } = scoreQuestionnaire(
      type,
      answers,
    );

    const record = await this.prisma.questionnaireResponse.create({
      data: {
        userId,
        type,
        answers,
        score,
        severityLabel,
        ...(subscores && { subscores: subscores as object }),
        entryMode: assisted ? 'PATIENT_ASSISTED_ENTRY' : 'PATIENT_REPORTED',
        scoringVersion: SCORING_VERSION[type],
      },
    });

    if (crisisFlag) {
      // Same safety net as journal/chatbot crisis detection.
      await this.notificationService.createNotification(
        userId,
        'Support is available',
        'We noticed you may be going through a very difficult time. Please reach out to our helpline: Umang 0317-4288665 or book a session with a therapist.',
        'CRISIS_DETECTED',
      );
      await this.notificationService.alertSupporters(userId, 'questionnaire');
    }

    return {
      ...record,
      interpretation: interpret(type, score, subscores),
      crisisFlag,
      ...(crisisFlag && { crisisSupport: CRISIS_MESSAGE }),
      disclaimer: DISCLAIMER,
    };
  }

  /** Newest first. Retired scales (common/scope.ts) are left out; each result carries what its score means. */
  async getMyHistory(userId: string, type?: QuestionnaireType) {
    const rows = await this.prisma.questionnaireResponse.findMany({
      where: { userId, type: type ?? { in: ACTIVE_QUESTIONNAIRES } },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({ ...r, interpretation: interpret(r.type, r.score, r.subscores) }));
  }

  /**
   * One instrument over time, for the follow-up comparison (report §3.1, §8.3).
   * Only results scored with the CURRENT version are compared; older-version
   * results are counted but not mixed in. Each point carries the change from
   * the previous one. Answers are not included.
   */
  async getTrend(userId: string, type: QuestionnaireType) {
    const version = SCORING_VERSION[type];
    const rows = await this.prisma.questionnaireResponse.findMany({
      where: { userId, type },
      select: { id: true, score: true, severityLabel: true, subscores: true, entryMode: true, scoringVersion: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });
    const same = rows.filter((r) => r.scoringVersion === version);
    const def = INSTRUMENTS[type];
    return {
      type,
      name: def.name,
      measures: def.measures,
      scoringVersion: version,
      otherVersionCount: rows.length - same.length,
      points: same.map((r, i) => {
        const meaning = interpret(type, r.score, r.subscores);
        return {
          id: r.id,
          takenAt: r.createdAt,
          score: r.score,
          maxScore: meaning?.maxScore ?? null,
          cutoff: meaning?.cutoff ?? null,
          result: meaning?.rating ?? r.severityLabel,
          entryMode: r.entryMode,
          changeFromPrevious: i === 0 ? null : r.score - same[i - 1].score,
        };
      }),
      note: 'A change in score is not a diagnosis or a measure of recovery. Discuss changes with a qualified professional.',
    };
  }

  async getPatientHistory(
    therapistId: string,
    patientId: string,
    type?: QuestionnaireType,
  ) {
    await assertTherapistPatientLink(this.prisma, therapistId, patientId);
    return this.getMyHistory(patientId, type);
  }
}
