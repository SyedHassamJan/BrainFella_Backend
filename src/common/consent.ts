import { PrismaService } from 'src/prisma/prisma.service';

/** Bump when the wording of what a patient agrees to changes. */
export const CONSENT_VERSION = '2026-12-05';

/**
 *  - GUARDIAN_SHARING / THERAPIST_SHARING: what a guardian or therapist may see
 *  - PRIVACY_TERMS: accepted the terms at sign-up, incl. external AI processing
 *  - CAMERA_ANALYSIS: chose to use the optional camera input
 */
export type ConsentType = 'GUARDIAN_SHARING' | 'THERAPIST_SHARING' | 'PRIVACY_TERMS' | 'CAMERA_ANALYSIS';

/**
 * Records what a patient agreed to share, with whom. Consent rows are never
 * edited: any active row for the same type and person is revoked, and a new
 * row is added when something is still being shared. Passing `granted: false`
 * only revokes. This gives a full, dated history of every sharing decision.
 */
export async function recordConsent(
  prisma: PrismaService,
  input: { patientId: string; type: ConsentType; subjectId: string | null; granted: boolean; scope: Record<string, unknown> },
  now: Date = new Date(),
): Promise<void> {
  await prisma.consent.updateMany({
    where: { patientId: input.patientId, consentType: input.type, subjectId: input.subjectId, revokedAt: null },
    data: { revokedAt: now },
  });
  if (!input.granted) return;
  await prisma.consent.create({
    data: {
      patientId: input.patientId,
      consentType: input.type,
      subjectId: input.subjectId,
      scope: input.scope as object,
      version: CONSENT_VERSION,
      grantedAt: now,
    },
  });
}
