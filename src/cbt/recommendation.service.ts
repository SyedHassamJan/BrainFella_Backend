import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { ACTIVE_PATHWAYS, ACTIVE_QUESTIONNAIRES } from 'src/common/scope';
import { assertTherapistPatientLink } from 'src/common/patient-access';
import {
  RECOMMENDATION_WINDOW_DAYS,
  RULES,
  RecInputs,
  RecPathway,
  RecQuestionnaire,
  Suggestion,
  basisKey,
  suggestExercises,
} from './recommendation-rules';

const DAY = 24 * 60 * 60 * 1000;
export type ReviewDecision = 'APPROPRIATE' | 'NOT_APPROPRIATE';

const EXERCISE_SELECT = { id: true, slug: true, title: true, category: true, pathway: true, duration: true, reviewStatus: true } as const;

/**
 * Rule-based CBT exercise suggestions (see recommendation-rules.ts), stored so a
 * clinician can mark each one appropriate or not. Recomputed whenever they are
 * read, so they always match the patient's latest answers; a suggestion whose
 * evidence changed goes back to PENDING review.
 */
@Injectable()
export class RecommendationService {
  constructor(private readonly prisma: PrismaService) {}

  /** The rule table, for clinicians reviewing the mapping itself. */
  listRules() {
    const retired = /^(phq9|gad7|dass|pq16|psy)-/; // scales and pathway out of scope (common/scope.ts)
    return RULES.filter((r) => !retired.test(r.id)).map(({ id, when, suggests }) => ({ id, when, suggests }));
  }

  /** The patient's own suggestions. A suggestion a clinician marked not appropriate is hidden. */
  async getMine(userId: string, now = new Date()) {
    await this.refresh(userId, now);
    const rows = await this.prisma.exerciseRecommendation.findMany({
      where: { userId, active: true, reviewStatus: { not: 'NOT_APPROPRIATE' }, exercise: { isActive: true } },
      include: { exercise: { select: EXERCISE_SELECT } },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((r) => ({
      id: r.id,
      exercise: r.exercise,
      reasons: r.reasons,
      reviewStatus: r.reviewStatus,
      // The clinician's note is for the patient only once they agreed with the suggestion.
      reviewNote: r.reviewStatus === 'APPROPRIATE' ? r.reviewNote : null,
      updatedAt: r.updatedAt,
    }));
  }

  /** A linked therapist's view: every current suggestion with its rules, evidence and review. */
  async getForPatient(therapistId: string, patientId: string, now = new Date()) {
    await assertTherapistPatientLink(this.prisma, therapistId, patientId);
    await this.refresh(patientId, now);
    const rows = await this.prisma.exerciseRecommendation.findMany({
      where: { userId: patientId, active: true },
      include: { exercise: { select: EXERCISE_SELECT }, reviewer: { select: { name: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((r) => ({
      id: r.id,
      exercise: r.exercise,
      ruleIds: r.ruleIds,
      reasons: r.reasons,
      basedOn: r.basedOn,
      reviewStatus: r.reviewStatus,
      reviewNote: r.reviewNote,
      reviewedAt: r.reviewedAt,
      reviewerName: r.reviewer?.name ?? null,
      updatedAt: r.updatedAt,
    }));
  }

  async review(therapistId: string, patientId: string, id: string, decision: ReviewDecision, note?: string) {
    await assertTherapistPatientLink(this.prisma, therapistId, patientId);
    const { count } = await this.prisma.exerciseRecommendation.updateMany({
      where: { id, userId: patientId, active: true },
      data: { reviewStatus: decision, reviewNote: note?.trim() || null, reviewedById: therapistId, reviewedAt: new Date() },
    });
    if (count === 0) throw new NotFoundException('Suggestion not found');
    return { id, reviewStatus: decision };
  }

  // ------------------------------------------------------------------ internals

  /** Re-runs the rules and stores the result. Idempotent; safe if two requests race. */
  async refresh(userId: string, now = new Date()): Promise<Suggestion[]> {
    const suggestions = suggestExercises(await this.loadInputs(userId, now));
    const exercises = await this.prisma.cbtExercise.findMany({
      where: { slug: { in: suggestions.map((s) => s.slug) }, isActive: true },
      select: { id: true, slug: true },
    });
    const idBySlug = new Map(exercises.map((e) => [e.slug!, e.id]));
    const keep: string[] = [];

    const existing = await this.prisma.exerciseRecommendation.findMany({ where: { userId }, select: { exerciseId: true, basisKey: true, active: true } });
    const prev = new Map(existing.map((e) => [e.exerciseId, e]));

    for (const s of suggestions) {
      const exerciseId = idBySlug.get(s.slug);
      if (!exerciseId) continue; // not seeded / deactivated by an admin
      keep.push(exerciseId);
      const key = basisKey(s);
      const old = prev.get(exerciseId);
      if (old && old.basisKey === key && old.active) continue; // unchanged: keep the review
      const data = {
        ruleIds: s.ruleIds,
        reasons: s.reasons as Prisma.InputJsonValue,
        basedOn: s.basedOn as unknown as Prisma.InputJsonValue,
        basisKey: key,
        active: true,
      };
      // New evidence: the earlier review no longer applies.
      const resetReview = { reviewStatus: 'PENDING', reviewNote: null, reviewedById: null, reviewedAt: null };
      try {
        await this.prisma.exerciseRecommendation.upsert({
          where: { userId_exerciseId: { userId, exerciseId } },
          create: { userId, exerciseId, ...data },
          update: { ...data, ...(old && old.basisKey === key ? {} : resetReview) },
        });
      } catch (e) {
        // A concurrent refresh created the same row first: theirs is equivalent.
        if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e;
      }
    }

    await this.prisma.exerciseRecommendation.updateMany({
      where: { userId, active: true, exerciseId: { notIn: keep } },
      data: { active: false },
    });
    return suggestions;
  }

  private async loadInputs(userId: string, now: Date): Promise<RecInputs> {
    const since = new Date(now.getTime() - RECOMMENDATION_WINDOW_DAYS * DAY);
    const sleepSince = new Date(now.getTime() - 14 * DAY);
    const [questionnaires, pathways, shortSleepNights] = await Promise.all([
      this.prisma.questionnaireResponse.findMany({
        where: { userId, type: { in: ACTIVE_QUESTIONNAIRES }, createdAt: { gte: since, lte: now } },
        orderBy: { createdAt: 'desc' },
        select: { id: true, type: true, score: true, severityLabel: true, subscores: true, answers: true, createdAt: true },
      }),
      this.prisma.pathwayAssessment.findMany({
        where: { userId, pathway: { in: ACTIVE_PATHWAYS }, createdAt: { gte: since, lte: now } },
        orderBy: { createdAt: 'desc' },
        select: { id: true, pathway: true, answers: true, nextStep: true, createdAt: true },
      }),
      this.prisma.moodLog.count({ where: { userId, loggedAt: { gte: sleepSince, lte: now }, sleepHours: { lt: 5 } } }),
    ]);
    return {
      questionnaires: latestPer(questionnaires, (r) => r.type) as RecQuestionnaire[],
      pathways: latestPer(pathways, (r) => r.pathway) as unknown as RecPathway[],
      shortSleepNights,
    };
  }
}

/** Rows are newest first; keeps the first per key. */
function latestPer<T>(rows: T[], key: (r: T) => string): T[] {
  const seen = new Set<string>();
  return rows.filter((r) => (seen.has(key(r)) ? false : (seen.add(key(r)), true)));
}
