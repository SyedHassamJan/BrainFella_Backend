import { BadRequestException } from '@nestjs/common';

import { QuestionnaireService } from './questionnaire.service';

describe('QuestionnaireService.submit crisis handling', () => {
  let prisma: any;
  let notifications: { createNotification: jest.Mock; notifyLinkedTherapistsOfCrisis: jest.Mock };
  let service: QuestionnaireService;

  beforeEach(() => {
    prisma = { questionnaireResponse: { create: jest.fn().mockImplementation(async ({ data }) => ({ id: 'q1', ...data })) } };
    notifications = { createNotification: jest.fn().mockResolvedValue({}), notifyLinkedTherapistsOfCrisis: jest.fn().mockResolvedValue(0) };
    service = new QuestionnaireService(prisma, notifications as any);
  });

  it('PHQ-9 item 9 above zero alerts the patient AND linked therapists, and returns support text', async () => {
    const r = await service.submit('u1', 'PHQ9', [0, 0, 0, 0, 0, 0, 0, 0, 1]);
    expect(r.crisisFlag).toBe(true);
    expect(r.crisisSupport).toMatch(/0317-4288665/);
    expect(notifications.createNotification).toHaveBeenCalledWith('u1', expect.any(String), expect.any(String), 'CRISIS_DETECTED');
    expect(notifications.notifyLinkedTherapistsOfCrisis).toHaveBeenCalledWith('u1', 'questionnaire');
  });

  it('item 9 at zero (even with a high total) alerts no one', async () => {
    const r = await service.submit('u1', 'PHQ9', [3, 3, 3, 3, 3, 3, 3, 3, 0]);
    expect(r.crisisFlag).toBe(false);
    expect(notifications.createNotification).not.toHaveBeenCalled();
    expect(notifications.notifyLinkedTherapistsOfCrisis).not.toHaveBeenCalled();
  });

  it('other instruments never raise the crisis alert', async () => {
    await service.submit('u1', 'GAD7', [3, 3, 3, 3, 3, 3, 3]);
    expect(notifications.notifyLinkedTherapistsOfCrisis).not.toHaveBeenCalled();
  });

  it('invalid answers are rejected before anything is stored or alerted', async () => {
    await expect(service.submit('u1', 'PHQ9', [1, 2])).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.questionnaireResponse.create).not.toHaveBeenCalled();
    expect(notifications.notifyLinkedTherapistsOfCrisis).not.toHaveBeenCalled();
  });
});

describe('QuestionnaireService: assisted entry and trend', () => {
  let prisma: any;
  let service: QuestionnaireService;
  beforeEach(() => {
    prisma = {
      questionnaireResponse: {
        create: jest.fn().mockImplementation(async ({ data }) => ({ id: 'q1', ...data })),
        findMany: jest.fn(),
      },
    };
    service = new QuestionnaireService(prisma, { createNotification: jest.fn(), notifyLinkedTherapistsOfCrisis: jest.fn() } as any);
  });

  it('labels an assisted entry and stores the scoring version', async () => {
    const r = await service.submit('u1', 'GAD7', [1, 1, 1, 1, 1, 1, 1], true);
    expect(r.entryMode).toBe('PATIENT_ASSISTED_ENTRY');
    expect(r.scoringVersion).toBe('1');
    const self = await service.submit('u1', 'GAD7', [1, 1, 1, 1, 1, 1, 1]);
    expect(self.entryMode).toBe('PATIENT_REPORTED');
  });

  it('compares only same-version results, with the change from the previous one', async () => {
    const d = (n: number) => new Date(2026, 11, n);
    prisma.questionnaireResponse.findMany.mockResolvedValue([
      { id: 'a', score: 20, severityLabel: 'Severe', entryMode: 'PATIENT_REPORTED', scoringVersion: '0', createdAt: d(1) },
      { id: 'b', score: 15, severityLabel: 'Moderately severe', entryMode: 'PATIENT_REPORTED', scoringVersion: '1', createdAt: d(2) },
      { id: 'c', score: 9, severityLabel: 'Mild', entryMode: 'PATIENT_ASSISTED_ENTRY', scoringVersion: '1', createdAt: d(9) },
    ]);
    const t = await service.getTrend('u1', 'PHQ9');
    expect(prisma.questionnaireResponse.findMany.mock.calls[0][0].where).toEqual({ userId: 'u1', type: 'PHQ9' });
    expect(t.otherVersionCount).toBe(1);
    expect(t.points.map((p) => [p.id, p.changeFromPrevious])).toEqual([['b', null], ['c', -6]]);
    expect(t.points[1].entryMode).toBe('PATIENT_ASSISTED_ENTRY');
    expect(JSON.stringify(t)).not.toMatch(/answers/);
  });
});
