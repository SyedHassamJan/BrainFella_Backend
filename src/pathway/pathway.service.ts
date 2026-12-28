import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { NotificationService } from 'src/notification/notification.service';
import { assertTherapistPatientLink } from 'src/common/patient-access';
import { Pathway } from 'src/types/enums';
import { ACTIVE_PATHWAYS } from 'src/common/scope';
import { INSTRUMENTS } from 'src/questionnaire/instruments';
import { interpret } from 'src/questionnaire/interpretation';
import { PATHWAYS } from './pathway-content';
import { NEXT_STEP_TEXT, NextStep, PathwayAnswer, cleanAnswers, routeAnswers } from './pathway-rules';
import { NEXT_STEP_TEXT_UR, OPTION_UR, PATHWAY_UR, QUESTION_UR, UR_TRANSLATION_NOTE, UR_TRANSLATION_STATUS } from './pathway-content-ur';
import { GuardianService } from 'src/guardian/guardian.service';

/** Where each part of a summary came from (Disorder-Specific Report §10.2). */
export type SourceLabel = 'PATIENT_REPORTED' | 'PATIENT_ASSISTED_ENTRY' | 'GUARDIAN_OBSERVED' | 'AI_GENERATED_SUMMARY' | 'CLINICIAN_REVIEWED';

/** How the patient's own answers were entered (report §3.2, §10.2). */
export type EntryMode = 'PATIENT_REPORTED' | 'PATIENT_ASSISTED_ENTRY';

const ASSISTED_NOTE =
  "Someone the patient chose helped read or enter these answers. The answers are the patient's own; they are not the helper's observations.";

export const SUMMARY_DISCLAIMER =
  'This summary organizes information you shared. It is not a medical diagnosis and cannot replace an assessment by a qualified professional.';

const LIMITATIONS = [
  'BrainHealth does not diagnose and cannot replace a clinical assessment.',
  'The guided questions and activities are a draft awaiting review by a qualified clinician.',
  'Answers are self-reported and may be incomplete; skipped questions are shown as skipped, never as "No".',
  'No AI-generated text is included in this summary.',
  'Guardian observations describe what a guardian could see; they cannot confirm private experiences such as thoughts, urges, voices or beliefs.',
];

const OBSERVATION_DAYS = 30;

const TRACKING_DAYS = 30;
const SLEEP_DAYS = 14;
const DAY = 24 * 60 * 60 * 1000;

type AssessmentRow = {
  id: string;
  userId: string;
  pathway: Pathway;
  answers: unknown;
  safetyFlag: boolean;
  nextStep: string;
  entryMode: string;
  createdAt: Date;
  reviewStatus: string;
  reviewedById: string | null;
  reviewedAt: Date | null;
  reviewNote: string | null;
};

@Injectable()
export class PathwayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationService: NotificationService,
    private readonly guardianService: GuardianService,
  ) {}

  getDefinition(pathway: Pathway) {
    const def = PATHWAYS[pathway];
    // Urdu is display text only: options keep their English value, which is what gets stored and routed.
    return {
      ...def,
      questionnaireName: def.questionnaire ? INSTRUMENTS[def.questionnaire].name : null,
      extraQuestionnaires: (def.extraQuestionnaires ?? []).map((type) => ({ type, name: INSTRUMENTS[type].name })),
      questions: def.questions.map((q) => ({
        ...q,
        ur: {
          text: QUESTION_UR[q.id]?.text ?? null,
          help: QUESTION_UR[q.id]?.help ?? null,
          options: q.options?.map((o) => OPTION_UR[o] ?? o),
        },
      })),
      ur: { ...PATHWAY_UR[pathway], status: UR_TRANSLATION_STATUS, note: UR_TRANSLATION_NOTE },
    };
  }

  async submit(userId: string, pathway: Pathway, answers: PathwayAnswer[], entryMode: EntryMode = 'PATIENT_REPORTED') {
    let clean: PathwayAnswer[];
    try {
      clean = cleanAnswers(pathway, answers);
    } catch (message) {
      throw new BadRequestException(String(message));
    }
    const routing = routeAnswers(pathway, clean);
    const row = await this.prisma.pathwayAssessment.create({
      data: {
        userId,
        pathway,
        answers: clean as object[],
        safetyFlag: routing.safetyFlag,
        nextStep: routing.nextStep,
        entryMode,
      },
    });

    if (routing.safetyFlag) {
      await this.notificationService.createNotification(
        userId,
        'Support is available',
        'We noticed you may be going through a very difficult time. Please reach out to our helpline: Umang 0317-4288665 or book a session with a therapist.',
        'CRISIS_DETECTED',
      );
      await this.notificationService.alertSupporters(userId, 'pathway');
    }
    return this.buildSummary(row);
  }

  getMyAssessments(userId: string, pathway?: Pathway) {
    return this.prisma.pathwayAssessment.findMany({
      where: { userId, pathway: pathway ?? { in: ACTIVE_PATHWAYS } },
      select: { id: true, pathway: true, safetyFlag: true, nextStep: true, entryMode: true, createdAt: true, reviewStatus: true, reviewedAt: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getMySummary(userId: string, id: string) {
    const row = await this.prisma.pathwayAssessment.findFirst({ where: { id, userId } });
    if (!row) throw new NotFoundException('Summary not found');
    return this.buildSummary(row);
  }

  async getPatientAssessments(therapistId: string, patientId: string) {
    await assertTherapistPatientLink(this.prisma, therapistId, patientId);
    return this.getMyAssessments(patientId);
  }

  async getPatientSummary(therapistId: string, patientId: string, id: string) {
    await assertTherapistPatientLink(this.prisma, therapistId, patientId);
    return this.getMySummary(patientId, id);
  }

  /**
   * A linked clinician marks a summary as reviewed (report §8.2 clinician_review).
   * Reviewing again updates the note and date. The patient is told.
   */
  async reviewAssessment(therapistId: string, patientId: string, id: string, note?: string) {
    await assertTherapistPatientLink(this.prisma, therapistId, patientId);
    const row = await this.prisma.pathwayAssessment.findFirst({ where: { id, userId: patientId }, select: { id: true } });
    if (!row) throw new NotFoundException('Summary not found');
    const updated = await this.prisma.pathwayAssessment.update({
      where: { id },
      data: { reviewStatus: 'REVIEWED', reviewedById: therapistId, reviewedAt: new Date(), reviewNote: note?.trim() || null },
    });
    const therapist = await this.prisma.user.findUnique({ where: { id: therapistId }, select: { name: true } });
    await this.notificationService.createNotification(
      patientId,
      'Your summary was reviewed',
      `${therapist?.name ?? 'Your therapist'} reviewed one of your support summaries. You can see their note on the summary.`,
      'PATHWAY_REVIEWED',
      therapistId,
    );
    return this.buildSummary(updated);
  }

  /**
   * A source-labelled screening-support summary (report §9). Every part says
   * where it came from; nothing is generated by a language model and there is
   * no score or probability for the disorder itself.
   */
  async buildSummary(row: AssessmentRow, now: Date = new Date()) {
    const def = PATHWAYS[row.pathway];
    const answers = (row.answers as PathwayAnswer[]) ?? [];
    const byId = new Map(answers.map((a) => [a.questionId, a]));

    const [questionnaire, extras, tracking, observations, reviewer] = await Promise.all([
      def.questionnaire
        ? this.prisma.questionnaireResponse.findFirst({
            where: { userId: row.userId, type: def.questionnaire },
            orderBy: { createdAt: 'desc' },
          })
        : null,
      def.extraQuestionnaires?.length
        ? Promise.all(
            def.extraQuestionnaires.map((type) =>
              this.prisma.questionnaireResponse.findFirst({ where: { userId: row.userId, type }, orderBy: { createdAt: 'desc' } }),
            ),
          )
        : [],
      row.pathway === 'BIPOLAR' ? this.sleepTracking(row.userId, now) : this.activityTracking(row.userId, row.pathway, now),
      this.guardianService.recentObservations(row.userId, OBSERVATION_DAYS, now),
      row.reviewedById ? this.prisma.user.findUnique({ where: { id: row.reviewedById }, select: { name: true } }) : null,
    ]);

    // A questionnaire at or above its published cut-off also calls for an assessment,
    // even when the guided questions alone pointed to nothing.
    const screenPositive = [questionnaire, ...extras].some((q) => q && interpret(q.type, q.score, q.subscores)?.screenPositive);
    const nextStep: NextStep = row.nextStep === 'information' && screenPositive ? 'routine_assessment' : (row.nextStep as NextStep);

    return {
      id: row.id,
      pathway: row.pathway,
      pathwayName: def.name,
      createdAt: row.createdAt,
      title: 'BrainHealth: Screening-Support Summary',
      disclaimer: SUMMARY_DISCLAIMER,
      patientReport: {
        source: (row.entryMode === 'PATIENT_ASSISTED_ENTRY' ? 'PATIENT_ASSISTED_ENTRY' : 'PATIENT_REPORTED') as SourceLabel,
        note: row.entryMode === 'PATIENT_ASSISTED_ENTRY' ? ASSISTED_NOTE : null,
        answers: def.questions.map((q) => {
          const a = byId.get(q.id);
          return { questionId: q.id, question: q.text, choice: a?.choice ?? null, text: a?.text ?? null, inputMode: a?.inputMode ?? null, skipped: !a };
        }),
      },
      questionnaire: !def.questionnaire
        ? { source: 'PATIENT_REPORTED' as SourceLabel, instrument: null, type: null, notIncluded: true, note: def.questionnaireNote ?? null }
        : questionnaire
        ? {
            source: (questionnaire.entryMode === 'PATIENT_ASSISTED_ENTRY' ? 'PATIENT_ASSISTED_ENTRY' : 'PATIENT_REPORTED') as SourceLabel,
            instrument: INSTRUMENTS[questionnaire.type].name,
            type: questionnaire.type,
            takenAt: questionnaire.createdAt,
            score: questionnaire.score,
            result: interpret(questionnaire.type, questionnaire.score, questionnaire.subscores)?.rating ?? questionnaire.severityLabel,
            interpretation: interpret(questionnaire.type, questionnaire.score, questionnaire.subscores),
            subscores: questionnaire.subscores,
            scoringVersion: questionnaire.scoringVersion,
          }
        : { source: 'PATIENT_REPORTED' as SourceLabel, instrument: INSTRUMENTS[def.questionnaire].name, type: def.questionnaire, missing: true },
      /** Optional further questionnaires the patient chose to take (only those taken). */
      otherQuestionnaires: extras
        .flatMap((q) => (q ? [q] : []))
        .map((q) => ({
          source: (q.entryMode === 'PATIENT_ASSISTED_ENTRY' ? 'PATIENT_ASSISTED_ENTRY' : 'PATIENT_REPORTED') as SourceLabel,
          instrument: INSTRUMENTS[q.type].name,
          type: q.type,
          takenAt: q.createdAt,
          score: q.score,
          result: interpret(q.type, q.score, q.subscores)?.rating ?? q.severityLabel,
          interpretation: interpret(q.type, q.score, q.subscores),
        })),
      tracking,
      guardianObservations: {
        source: 'GUARDIAN_OBSERVED' as SourceLabel,
        collected: observations.length > 0,
        days: OBSERVATION_DAYS,
        items: observations,
        note: observations.length
          ? 'Recorded separately by the guardian the patient invited. Observable changes only; not a verified symptom.'
          : 'No guardian observations in the last 30 days.',
      },
      clinicianReview: {
        source: 'CLINICIAN_REVIEWED' as SourceLabel,
        status: row.reviewStatus === 'REVIEWED' ? ('REVIEWED' as const) : ('PENDING' as const),
        reviewerName: reviewer?.name ?? null,
        reviewedAt: row.reviewedAt,
        note: row.reviewNote,
      },
      safety: {
        flagged: row.safetyFlag,
        message: row.safetyFlag
          ? 'A safety concern was raised in these answers. Urgent support information was shown and any linked therapist was alerted.'
          : 'No immediate safety concern was disclosed in these answers. This does not guarantee safety.',
      },
      nextStep: { code: nextStep, text: NEXT_STEP_TEXT[nextStep], textUr: NEXT_STEP_TEXT_UR[nextStep] },
      limitations: LIMITATIONS,
      contentStatus: def.reviewStatus,
    };
  }

  /** OCD: how often the pathway's activities were used recently (counts only, never content). */
  private async activityTracking(userId: string, pathway: Pathway, now: Date) {
    const since = new Date(now.getTime() - TRACKING_DAYS * DAY);
    const exercises = await this.prisma.cbtExercise.findMany({
      where: { pathway, isActive: true },
      select: { id: true, title: true, _count: { select: { entries: { where: { userId, createdAt: { gte: since } } } } } },
      orderBy: { title: 'asc' },
    });
    return {
      kind: 'activities' as const,
      source: 'PATIENT_REPORTED' as SourceLabel,
      days: TRACKING_DAYS,
      activities: exercises.map((e) => ({ exerciseId: e.id, title: e.title, entries: e._count.entries })),
    };
  }

  /** Bipolar: mood, energy and sleep from check-ins over the last two weeks. */
  private async sleepTracking(userId: string, now: Date) {
    const since = new Date(now.getTime() - SLEEP_DAYS * DAY);
    const logs = await this.prisma.moodLog.findMany({
      where: { userId, loggedAt: { gte: since } },
      select: { intensity: true, energy: true, sleepHours: true },
    });
    const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);
    const sleep = logs.map((l) => l.sleepHours).filter((x): x is number => x !== null);
    const energy = logs.map((l) => l.energy).filter((x): x is number => x !== null);
    return {
      kind: 'mood_energy_sleep' as const,
      source: 'PATIENT_REPORTED' as SourceLabel,
      days: SLEEP_DAYS,
      checkIns: logs.length,
      averageEnergy: avg(energy),
      averageSleepHours: avg(sleep),
      shortestSleepHours: sleep.length ? Math.min(...sleep) : null,
      nightsUnder5Hours: sleep.filter((h) => h < 5).length,
    };
  }
}
