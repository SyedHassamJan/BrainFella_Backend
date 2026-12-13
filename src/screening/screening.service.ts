import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { containsCrisisKeywords } from 'src/common/crisis';
import { MlServiceClient } from './ml-service.client';
import { SignalService } from './signal.service';
import { TextAnalysisService } from './text-analysis.service';

/**
 * Orchestrates the screening inputs. The raw input (typed text, transcript,
 * audio, image) is returned to the caller and never persisted; only derived
 * signals are stored (SignalService) for the fusion layer.
 */
@Injectable()
export class ScreeningService {
  constructor(
    private readonly textAnalysis: TextAnalysisService,
    private readonly mlService: MlServiceClient,
    private readonly signals: SignalService,
    private readonly prisma: PrismaService,
  ) {}

  /** The camera is optional; when the patient has switched it off, no image is analysed at all. */
  private async assertCameraEnabled(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { cameraAnalysisEnabled: true } });
    if (user?.cameraAnalysisEnabled === false) {
      throw new ForbiddenException('Camera analysis is switched off in your privacy settings. Turn it on there if you would like to use it.');
    }
  }

  async analyzeText(userId: string, text: string) {
    const result = await this.textAnalysis.analyze(userId, text);
    await this.signals.saveText(userId, result, 'typed');
    return result;
  }

  /**
   * Voice -> Whisper transcript (ML service) -> the same text analysis as typed
   * text. The detected language is passed along, never forced: non-English
   * speech is transcribed but not emotion-scored.
   */
  async analyzeVoice(userId: string, audio: string, language?: string) {
    const voice = await this.mlService.analyzeVoice(audio, language);
    const textAnalysis = await this.textAnalysis.analyze(userId, voice.transcript, voice.language);
    const [, textSignalId] = await Promise.all([
      this.signals.saveVoice(userId, voice),
      this.signals.saveText(userId, textAnalysis, 'voice'),
    ]);
    // The id lets the patient correct the transcript afterwards (report §2.3).
    return { ...voice, textAnalysis, textSignalId: textSignalId ?? null };
  }

  /**
   * The patient corrected what Whisper heard. The corrected text is analysed
   * again and REPLACES the signal derived from the original transcript, so only
   * what the patient confirmed counts. A crisis flag raised by the original
   * transcript is never removed by a correction (safety errs on the side of
   * caution), and new crisis words in the correction raise one.
   */
  async correctVoiceTranscript(userId: string, signalId: string, transcript: string, language?: string) {
    const signal = await this.signals.findOwnVoiceText(userId, signalId);
    if (!signal) throw new NotFoundException('That voice check-in can no longer be corrected. Please record a new one.');
    const corrected = await this.textAnalysis.analyze(userId, transcript, language);
    const keptCrisis = signal.crisisFlag === true;
    const result = keptCrisis && !corrected.crisisFlag ? { ...corrected, crisisFlag: true } : corrected;
    await this.signals.replaceText(signalId, result, 'voice');
    return { transcript, textAnalysis: result, textSignalId: signalId, corrected: true };
  }

  /**
   * Speech-to-text only, as an accessibility aid for typed answers (pathway
   * questions). Nothing is scored and nothing is stored: the patient reviews
   * and edits the text before it is used anywhere.
   */
  async transcribe(audio: string, language?: string) {
    const voice = await this.mlService.analyzeVoice(audio, language);
    return {
      transcript: voice.transcript,
      language: voice.language,
      crisisFlag: containsCrisisKeywords(voice.transcript),
    };
  }

  async analyzeFace(userId: string, image: string) {
    await this.assertCameraEnabled(userId);
    const face = await this.mlService.analyzeFace(image);
    await this.signals.saveFacial(userId, face);
    return face;
  }
}
