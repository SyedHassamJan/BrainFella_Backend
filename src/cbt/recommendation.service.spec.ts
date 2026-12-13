import { RecommendationService } from './recommendation.service';

describe('RecommendationService.refresh', () => {
  const NOW = new Date('2026-12-13T10:00:00Z');
  let prisma: any;
  let service: RecommendationService;

  beforeEach(() => {
    prisma = {
      questionnaireResponse: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'q2', type: 'PHQ9', score: 12, severityLabel: 'Moderate', subscores: null, answers: [], createdAt: NOW },
          { id: 'q1', type: 'PHQ9', score: 3, severityLabel: 'Minimal', subscores: null, answers: [], createdAt: new Date('2026-12-01') },
        ]),
      },
      pathwayAssessment: { findMany: jest.fn().mockResolvedValue([]) },
      moodLog: { count: jest.fn().mockResolvedValue(0) },
      cbtExercise: { findMany: jest.fn().mockResolvedValue([{ id: 'e-tr', slug: 'gen-thought-record' }, { id: 'e-as', slug: 'gen-activity-scheduling' }]) },
      exerciseRecommendation: {
        findMany: jest.fn().mockResolvedValue([]),
        upsert: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    service = new RecommendationService(prisma);
  });

  it('uses only the latest result per questionnaire and stores each suggestion with its reason', async () => {
    const s = await service.refresh('u1', NOW);
    expect(s.map((x) => x.slug)).toEqual(['gen-thought-record', 'gen-activity-scheduling']);
    const create = prisma.exerciseRecommendation.upsert.mock.calls[0][0].create;
    expect(create).toMatchObject({ userId: 'u1', exerciseId: 'e-tr', ruleIds: ['phq9-moderate'], active: true });
    expect(create.reasons[0]).toMatch(/PHQ-9 on 2026-12-13: Moderate/);
    expect(prisma.exerciseRecommendation.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u1', active: true, exerciseId: { notIn: ['e-tr', 'e-as'] } },
      data: { active: false },
    });
  });

  it('keeps a clinician review while the evidence is unchanged, and resets it on new evidence', async () => {
    await service.refresh('u1', NOW);
    const key = prisma.exerciseRecommendation.upsert.mock.calls[0][0].create.basisKey;
    prisma.exerciseRecommendation.upsert.mockClear();
    prisma.exerciseRecommendation.findMany.mockResolvedValue([{ exerciseId: 'e-tr', basisKey: key, active: true }]);
    await service.refresh('u1', NOW);
    expect(prisma.exerciseRecommendation.upsert.mock.calls.map((c: any) => c[0].create.exerciseId)).toEqual(['e-as']);

    prisma.exerciseRecommendation.upsert.mockClear();
    prisma.exerciseRecommendation.findMany.mockResolvedValue([{ exerciseId: 'e-tr', basisKey: 'old-evidence', active: true }]);
    await service.refresh('u1', NOW);
    const update = prisma.exerciseRecommendation.upsert.mock.calls[0][0].update;
    expect(update).toMatchObject({ reviewStatus: 'PENDING', reviewedById: null });
  });
});

describe('RecommendationService.review', () => {
  const linked = (yes: boolean) => ({
    appointment: { findFirst: jest.fn().mockResolvedValue(yes ? { id: 'a1' } : null) },
    therapistConnection: { findFirst: jest.fn().mockResolvedValue(null) },
  });

  it('needs a therapist linked to the patient', async () => {
    const prisma: any = { ...linked(false), exerciseRecommendation: { updateMany: jest.fn() } };
    await expect(new RecommendationService(prisma).review('t1', 'p1', 'r1', 'APPROPRIATE')).rejects.toThrow(/not linked/);
    expect(prisma.exerciseRecommendation.updateMany).not.toHaveBeenCalled();
  });

  it("only touches that patient's current suggestion, and records who reviewed it", async () => {
    const prisma: any = { ...linked(true), exerciseRecommendation: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) } };
    await new RecommendationService(prisma).review('t1', 'p1', 'r1', 'NOT_APPROPRIATE', '  not for now ');
    const arg = prisma.exerciseRecommendation.updateMany.mock.calls[0][0];
    expect(arg.where).toEqual({ id: 'r1', userId: 'p1', active: true });
    expect(arg.data).toMatchObject({ reviewStatus: 'NOT_APPROPRIATE', reviewNote: 'not for now', reviewedById: 't1' });
  });

  it("is a 404 for a suggestion that is not this patient's", async () => {
    const prisma: any = { ...linked(true), exerciseRecommendation: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) } };
    await expect(new RecommendationService(prisma).review('t1', 'p1', 'other', 'APPROPRIATE')).rejects.toThrow(/not found/);
  });
});
