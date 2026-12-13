import { BadRequestException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { verify } from 'argon2';
import { PrismaService } from 'src/prisma/prisma.service';
import { recordConsent } from 'src/common/consent';
import { Role } from 'src/types/enums';

/** Bump when the export layout changes. */
export const EXPORT_FORMAT_VERSION = '1';

/** Roles that may delete their own account in the app. Therapists and admins go through an administrator (they hold other people's records). */
const SELF_DELETE_ROLES: Role[] = [Role.PATIENT, Role.GUARDIAN];

/**
 * The patient's own privacy controls (Disorder-Specific Report §13):
 * optional camera input, a copy of their data, and deleting their account.
 * Exports and deletions are written to the audit log.
 */
@Injectable()
export class AccountService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Camera analysis on/off. Switching it off also deletes stored facial
   * signals (data minimization), so nothing from the camera remains to be
   * weighed even if it is switched on again later.
   */
  async setCameraAnalysis(userId: string, enabled: boolean) {
    const [user] = await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { cameraAnalysisEnabled: enabled }, select: { cameraAnalysisEnabled: true } }),
      ...(enabled ? [] : [this.prisma.screeningSignal.deleteMany({ where: { userId, modality: 'FACIAL' } })]),
    ]);
    await recordConsent(this.prisma, { patientId: userId, type: 'CAMERA_ANALYSIS', subjectId: null, granted: enabled, scope: { cameraAnalysis: enabled } });
    return user;
  }

  /** Everything stored about the user, as JSON. Secrets (password hash, refresh token, invite code) are never included. */
  async exportData(userId: string) {
    const p = this.prisma;
    const user = await p.user.findUnique({
      where: { id: userId },
      select: {
        id: true, email: true, name: true, role: true, phone: true, profileImage: true, createdAt: true, updatedAt: true,
        onboardingCompletedAt: true, cameraAnalysisEnabled: true, patientProfile: true,
      },
    });
    if (!user) throw new NotFoundException('Account not found');

    const [
      journalEntries, moodLogs, chatSessions, questionnaireResponses, riskAssessments, screeningSignals,
      pathwayAssessments, activityEntries, exerciseCompletions, erpPlans, appointments, guardianLink,
      guardianObservationsAboutMe, guardianObservationsWritten, consents, notifications, exerciseRecommendations,
    ] = await Promise.all([
      p.journalEntry.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } }),
      p.moodLog.findMany({ where: { userId }, orderBy: { loggedAt: 'asc' } }),
      p.chatSession.findMany({ where: { userId }, include: { messages: { orderBy: { createdAt: 'asc' } } }, orderBy: { createdAt: 'asc' } }),
      p.questionnaireResponse.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } }),
      p.riskAssessment.findMany({ where: { userId }, orderBy: { computedAt: 'asc' } }),
      p.screeningSignal.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } }),
      p.pathwayAssessment.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } }),
      p.activityEntry.findMany({ where: { userId }, include: { exercise: { select: { title: true } } }, orderBy: { createdAt: 'asc' } }),
      p.exerciseCompletion.findMany({ where: { userId }, include: { exercise: { select: { title: true } } } }),
      p.erpPlan.findMany({ where: { patientId: userId }, include: { progress: true } }),
      p.appointment.findMany({
        where: { patientId: userId },
        // therapistNotes are the therapist's clinical notes, not part of the patient's own record here.
        select: { id: true, scheduledAt: true, duration: true, sessionType: true, status: true, notes: true, createdAt: true, therapist: { select: { name: true } } },
      }),
      p.guardianLink.findUnique({
        where: { patientId: userId },
        select: { guardianEmail: true, guardianName: true, relationship: true, isConfirmed: true, acceptedAt: true, permissions: true, createdAt: true },
      }),
      p.guardianObservation.findMany({ where: { patientId: userId }, orderBy: { createdAt: 'asc' } }),
      p.guardianObservation.findMany({ where: { guardianId: userId }, orderBy: { createdAt: 'asc' } }),
      p.consent.findMany({ where: { patientId: userId }, orderBy: { grantedAt: 'asc' } }),
      p.notification.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } }),
      p.exerciseRecommendation.findMany({
        where: { userId },
        select: { reasons: true, active: true, reviewStatus: true, createdAt: true, exercise: { select: { title: true } } },
      }),
    ]);

    await this.audit(userId, user.role, 'EXPORT /user/me/export', 'account');
    return {
      format: { name: 'BrainHealth personal data export', version: EXPORT_FORMAT_VERSION },
      exportedAt: new Date().toISOString(),
      account: user,
      journalEntries, moodLogs, chatSessions, questionnaireResponses, riskAssessments, screeningSignals,
      pathwayAssessments, activityEntries, exerciseCompletions, erpPlans, appointments, guardianLink,
      guardianObservationsAboutMe, guardianObservationsWritten, consents, notifications, exerciseRecommendations,
    };
  }

  /**
   * Permanently deletes the account and everything that belongs to it, in one
   * transaction. Re-authentication is required: the password for password
   * accounts, typing DELETE for Google-only accounts.
   * The audit log keeps an id-only record that an account was deleted.
   */
  async deleteAccount(userId: string, input: { password?: string; confirm: string }) {
    if (input.confirm !== 'DELETE') throw new BadRequestException('Type DELETE to confirm.');
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true, password: true } });
    if (!user) throw new NotFoundException('Account not found');
    if (!SELF_DELETE_ROLES.includes(user.role)) {
      throw new ForbiddenException('Therapist and administrator accounts are closed by an administrator, because other people\'s records depend on them.');
    }
    if (user.password) {
      if (!input.password || !(await verify(user.password, input.password))) throw new UnauthorizedException('That password is not correct.');
    }

    const p = this.prisma;
    const reviewed = await p.therapistReview.findMany({ where: { patientId: userId }, select: { therapistProfileId: true }, distinct: ['therapistProfileId'] });
    await p.$transaction(async (tx) => {
      await tx.appointment.deleteMany({ where: { patientId: userId } });
      await tx.weeklyReport.deleteMany({ where: { OR: [{ patientId: userId }, { guardianId: userId }] } });
      await tx.questionnaireResponse.deleteMany({ where: { userId } });
      await tx.screeningSignal.deleteMany({ where: { userId } });
      await tx.riskAssessment.deleteMany({ where: { userId } });
      await tx.therapistReview.deleteMany({ where: { patientId: userId } });
      await tx.notification.deleteMany({ where: { OR: [{ userId }, { relatedUserId: userId }] } });
      // Everything else (journal, mood, chat, pathways, activities, ERP, consents, guardian link...) cascades.
      await tx.user.delete({ where: { id: userId } });
      // Keep the therapists' cached rating in step with the reviews that remain.
      for (const { therapistProfileId } of reviewed) {
        const all = await tx.therapistReview.aggregate({ where: { therapistProfileId }, _avg: { rating: true }, _count: { rating: true } });
        await tx.therapistProfile.update({ where: { id: therapistProfileId }, data: { rating: all._avg.rating ?? 0, totalReviews: all._count.rating } });
      }
    });
    await this.audit(userId, user.role, 'DELETE /user/me', 'account');
    return { deleted: true };
  }

  private async audit(actorId: string, actorRole: string, action: string, resourceType: string) {
    await this.prisma.auditLog
      .create({ data: { actorId, actorRole, action, resourceType, subjectUserId: actorId, outcome: 'allowed', statusCode: 200 } })
      .catch(() => undefined); // logging never breaks the request
  }
}
