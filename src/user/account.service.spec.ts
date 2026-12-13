import { hash } from 'argon2';
import { AccountService } from './account.service';

describe('AccountService', () => {
  let prisma: any;
  let tx: any;
  let service: AccountService;

  beforeEach(() => {
    const model = () => ({
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      create: jest.fn().mockResolvedValue({}),
      delete: jest.fn().mockResolvedValue({}),
      aggregate: jest.fn().mockResolvedValue({ _avg: { rating: 4 }, _count: { rating: 2 } }),
    });
    tx = {
      appointment: model(), weeklyReport: model(), questionnaireResponse: model(), screeningSignal: model(), riskAssessment: model(),
      therapistReview: model(), notification: model(), user: model(), therapistProfile: model(),
    };
    prisma = {
      ...Object.fromEntries(
        ['user', 'journalEntry', 'moodLog', 'chatSession', 'questionnaireResponse', 'riskAssessment', 'screeningSignal', 'pathwayAssessment',
          'activityEntry', 'exerciseCompletion', 'erpPlan', 'appointment', 'guardianLink', 'guardianObservation', 'consent', 'notification',
          'therapistReview', 'auditLog', 'exerciseRecommendation'].map((k) => [k, model()]),
      ),
      $transaction: jest.fn().mockImplementation(async (arg: any) => (typeof arg === 'function' ? arg(tx) : Promise.all(arg))),
    };
    prisma.user.update.mockResolvedValue({ cameraAnalysisEnabled: false });
    service = new AccountService(prisma);
  });

  describe('camera analysis', () => {
    it('switching off deletes stored facial signals and records the consent change', async () => {
      await service.setCameraAnalysis('u1', false);
      expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 'u1' }, data: { cameraAnalysisEnabled: false }, select: { cameraAnalysisEnabled: true } });
      expect(prisma.screeningSignal.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u1', modality: 'FACIAL' } });
      expect(prisma.consent.updateMany.mock.calls[0][0].where).toMatchObject({ patientId: 'u1', consentType: 'CAMERA_ANALYSIS' });
      expect(prisma.consent.create).not.toHaveBeenCalled();
    });
    it('switching on deletes nothing and records a granted consent', async () => {
      await service.setCameraAnalysis('u1', true);
      expect(prisma.screeningSignal.deleteMany).not.toHaveBeenCalled();
      expect(prisma.consent.create.mock.calls[0][0].data).toMatchObject({ consentType: 'CAMERA_ANALYSIS', scope: { cameraAnalysis: true } });
    });
  });

  describe('export', () => {
    it('never selects secrets, scopes every query to the user and logs the export', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'u1', role: 'PATIENT' });
      const out = await service.exportData('u1');
      const select = prisma.user.findUnique.mock.calls[0][0].select;
      expect(select.password).toBeUndefined();
      expect(select.hashedRefreshToken).toBeUndefined();
      expect(prisma.guardianLink.findUnique.mock.calls[0][0].select.inviteCode).toBeUndefined();
      expect(prisma.appointment.findMany.mock.calls[0][0].select.therapistNotes).toBeUndefined();
      expect(prisma.journalEntry.findMany.mock.calls[0][0].where).toEqual({ userId: 'u1' });
      expect(prisma.auditLog.create.mock.calls[0][0].data).toMatchObject({ actorId: 'u1', action: 'EXPORT /user/me/export' });
      expect(out.format.version).toBe('1');
    });
  });

  describe('delete', () => {
    it('needs DELETE typed exactly', async () => {
      await expect(service.deleteAccount('u1', { confirm: 'delete' })).rejects.toThrow(/Type DELETE/);
    });
    it('needs the right password for a password account', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'u1', role: 'PATIENT', password: await hash('right-password') });
      await expect(service.deleteAccount('u1', { confirm: 'DELETE', password: 'wrong-password' })).rejects.toThrow(/not correct/);
      await expect(service.deleteAccount('u1', { confirm: 'DELETE' })).rejects.toThrow(/not correct/);
      expect(tx.user.delete).not.toHaveBeenCalled();
    });
    it('refuses therapist and admin accounts', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 't1', role: 'THERAPIST', password: null });
      await expect(service.deleteAccount('t1', { confirm: 'DELETE' })).rejects.toThrow(/closed by an administrator/);
    });
    it('removes non-cascading records, then the user, recomputes ratings, and logs it', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'u1', role: 'PATIENT', password: await hash('right-password') });
      prisma.therapistReview.findMany.mockResolvedValue([{ therapistProfileId: 'tp1' }]);
      await expect(service.deleteAccount('u1', { confirm: 'DELETE', password: 'right-password' })).resolves.toEqual({ deleted: true });
      expect(tx.appointment.deleteMany).toHaveBeenCalledWith({ where: { patientId: 'u1' } });
      expect(tx.questionnaireResponse.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u1' } });
      expect(tx.notification.deleteMany).toHaveBeenCalledWith({ where: { OR: [{ userId: 'u1' }, { relatedUserId: 'u1' }] } });
      expect(tx.user.delete).toHaveBeenCalledWith({ where: { id: 'u1' } });
      expect(tx.therapistProfile.update).toHaveBeenCalledWith({ where: { id: 'tp1' }, data: { rating: 4, totalReviews: 2 } });
      expect(prisma.auditLog.create.mock.calls[0][0].data).toMatchObject({ action: 'DELETE /user/me' });
    });
  });
});
