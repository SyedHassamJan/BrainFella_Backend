import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from 'src/prisma/prisma.service';
import { FUSION } from './fusion/fusion.config';
import { SignalInput } from './fusion/fusion.service';
import { TextAnalysisResult } from './text-analysis.service';
import { VoiceResult, FaceResult } from './ml-service.client';

/** A voice transcript can be corrected for this long after it was recorded. */
export const CORRECTION_WINDOW_MS = 60 * 60 * 1000;

function textPayload(r: TextAnalysisResult, source: 'typed' | 'voice') {
  return {
    source,
    sentiment: r.sentiment,
    emotionalTone: r.emotionalTone ? { emotion: r.emotionalTone.emotion, score: r.emotionalTone.score } : null,
    depressionLanguageScore: r.depressionLanguageScore,
    anxietyLanguageScore: r.anxietyLanguageScore,
    stressLanguageScore: r.stressLanguageScore,
    ocdLanguageScore: r.ocdLanguageScore,
    bipolarLanguageScore: r.bipolarLanguageScore,
    crisisFlag: r.crisisFlag,
  };
}

/**
 * Stores the DERIVED signals from screening inputs so the fusion layer can use
 * whichever modes the user has provided. Only numbers and labels are stored -
 * never the image, audio, transcript or typed text - and they are deleted
 * after FUSION.signalRetentionDays.
 *
 * Failing to store a signal must never fail the analysis the user asked for,
 * so every save logs (without content) and carries on.
 */
@Injectable()
export class SignalService {
  private readonly logger = new Logger(SignalService.name);

  constructor(private readonly prisma: PrismaService) {}

  saveFacial(userId: string, r: FaceResult) {
    return this.save(userId, 'FACIAL', {
      emotion: r.emotion,
      emotionScores: r.emotionScores,
      eyeContact: r.eyeContact,
      headPose: r.headPose,
    });
  }

  saveVoice(userId: string, r: VoiceResult) {
    // Timing only: the transcript is deliberately not stored.
    return this.save(userId, 'VOICE', {
      duration: r.duration,
      language: r.language,
      languageProbability: r.languageProbability,
      speakingRate: r.speakingRate,
      pauseCount: r.pauseCount,
    });
  }

  saveText(userId: string, r: TextAnalysisResult, source: 'typed' | 'voice'): Promise<string | undefined> {
    // Nothing worth keeping if no model scored it and it wasn't a crisis.
    if (!r.available && !r.crisisFlag) return Promise.resolve(undefined);
    return this.save(userId, 'TEXT', textPayload(r, source));
  }

  /** A voice-derived text signal of this user that is still recent enough to correct. */
  async findOwnVoiceText(userId: string, id: string): Promise<{ crisisFlag?: boolean } | null> {
    const since = new Date(Date.now() - CORRECTION_WINDOW_MS);
    const row = await this.prisma.screeningSignal.findFirst({
      where: { id, userId, modality: 'TEXT', createdAt: { gte: since } },
      select: { payload: true },
    });
    const payload = row?.payload as { source?: string; crisisFlag?: boolean } | undefined;
    return payload?.source === 'voice' ? payload : null;
  }

  async replaceText(id: string, r: TextAnalysisResult, source: 'typed' | 'voice') {
    await this.prisma.screeningSignal.update({ where: { id }, data: { payload: { ...textPayload(r, source), corrected: true } } });
  }

  private async save(userId: string, modality: 'FACIAL' | 'VOICE' | 'TEXT', payload: object): Promise<string | undefined> {
    try {
      const row = await this.prisma.screeningSignal.create({ data: { userId, modality, payload }, select: { id: true } });
      return row.id;
    } catch (e) {
      this.logger.warn(`could not store ${modality} signal: ${(e as Error).message}`);
      return undefined;
    }
  }

  /** Delete stored facial signals (the patient switched the camera off: data minimization). */
  async deleteFacial(userId: string) {
    const { count } = await this.prisma.screeningSignal.deleteMany({ where: { userId, modality: 'FACIAL' } });
    return count;
  }

  async getRecent(userId: string, since: Date): Promise<SignalInput[]> {
    const rows = await this.prisma.screeningSignal.findMany({
      where: { userId, createdAt: { gte: since } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map((r) => ({ modality: r.modality, payload: r.payload, createdAt: r.createdAt }));
  }

  /** Data minimization: derived signals are kept for 30 days only. */
  @Cron('0 3 * * *', { name: 'screening-signal-purge' })
  async purgeExpired(now: Date = new Date()) {
    const cutoff = new Date(now.getTime() - FUSION.signalRetentionDays * 24 * 60 * 60 * 1000);
    const { count } = await this.prisma.screeningSignal.deleteMany({ where: { createdAt: { lt: cutoff } } });
    if (count) this.logger.log(`purged ${count} expired screening signal(s)`);
    return count;
  }
}
