import { ScreeningService } from './screening.service';

const voice = (language: string) => ({
  transcript: 'I have been feeling tired.',
  duration: 3,
  language,
  languageProbability: 0.99,
  speakingRate: 100,
  pauseCount: 0,
  models: {},
  note: '',
});

describe('ScreeningService', () => {
  const textResult = { available: true, crisisFlag: false } as any;
  let text: { analyze: jest.Mock };
  let ml: { analyzeVoice: jest.Mock; analyzeFace: jest.Mock };
  let signals: { saveText: jest.Mock; saveVoice: jest.Mock; saveFacial: jest.Mock; findOwnVoiceText: jest.Mock; replaceText: jest.Mock };
  let service: ScreeningService;
  let prisma: { user: { findUnique: jest.Mock } };

  beforeEach(() => {
    text = { analyze: jest.fn().mockResolvedValue(textResult) };
    ml = { analyzeVoice: jest.fn(), analyzeFace: jest.fn() };
    signals = {
      findOwnVoiceText: jest.fn(),
      replaceText: jest.fn().mockResolvedValue(undefined),
      saveText: jest.fn().mockResolvedValue(undefined),
      saveVoice: jest.fn().mockResolvedValue(undefined),
      saveFacial: jest.fn().mockResolvedValue(undefined),
    };
    prisma = { user: { findUnique: jest.fn().mockResolvedValue({ cameraAnalysisEnabled: true }) } };
    service = new ScreeningService(text as any, ml as any, signals as any, prisma as any);
  });

  it('runs the transcript through text analysis with the DETECTED language', async () => {
    ml.analyzeVoice.mockResolvedValue(voice('en'));
    const r = await service.analyzeVoice('u1', 'QUJD');
    expect(text.analyze).toHaveBeenCalledWith('u1', 'I have been feeling tired.', 'en');
    expect(r.textAnalysis).toBe(textResult);
    expect(r.transcript).toBe('I have been feeling tired.');
  });

  it('passes a non-English detected language through (text analysis then skips scoring)', async () => {
    ml.analyzeVoice.mockResolvedValue(voice('ur'));
    await service.analyzeVoice('u1', 'QUJD');
    expect(text.analyze).toHaveBeenCalledWith('u1', expect.any(String), 'ur');
  });

  it('does not force a language unless the caller supplied one', async () => {
    ml.analyzeVoice.mockResolvedValue(voice('en'));
    await service.analyzeVoice('u1', 'QUJD');
    expect(ml.analyzeVoice).toHaveBeenCalledWith('QUJD', undefined);
  });

  it('does not run text analysis when voice analysis fails', async () => {
    ml.analyzeVoice.mockRejectedValue(new Error('no speech'));
    await expect(service.analyzeVoice('u1', 'QUJD')).rejects.toThrow('no speech');
    expect(text.analyze).not.toHaveBeenCalled();
  });

  it('analyzes typed text without a language hint', async () => {
    await service.analyzeText('u1', 'hello');
    expect(text.analyze).toHaveBeenCalledWith('u1', 'hello');
  });

  it('stores derived signals after typed-text analysis', async () => {
    await service.analyzeText('u1', 'hello');
    expect(signals.saveText).toHaveBeenCalledWith('u1', textResult, 'typed');
  });

  it('stores voice timing and the transcript-derived text signal (as source "voice")', async () => {
    const v = voice('en');
    ml.analyzeVoice.mockResolvedValue(v);
    await service.analyzeVoice('u1', 'QUJD');
    expect(signals.saveVoice).toHaveBeenCalledWith('u1', v);
    expect(signals.saveText).toHaveBeenCalledWith('u1', textResult, 'voice');
  });

  it('stores nothing when voice analysis fails', async () => {
    ml.analyzeVoice.mockRejectedValue(new Error('no speech'));
    await expect(service.analyzeVoice('u1', 'QUJD')).rejects.toThrow();
    expect(signals.saveVoice).not.toHaveBeenCalled();
    expect(signals.saveText).not.toHaveBeenCalled();
  });

  it('face: forwards the image, stores the signal, returns the ML result', async () => {
    const face = { emotion: 'happy', emotionScores: {}, eyeContact: true, headPose: {} };
    ml.analyzeFace.mockResolvedValue(face);
    await expect(service.analyzeFace('u1', 'SU1H')).resolves.toBe(face);
    expect(ml.analyzeFace).toHaveBeenCalledWith('SU1H');
    expect(signals.saveFacial).toHaveBeenCalledWith('u1', face);
  });

  it('face: stores nothing when the ML service rejects the image', async () => {
    ml.analyzeFace.mockRejectedValue(new Error('no face'));
    await expect(service.analyzeFace('u1', 'SU1H')).rejects.toThrow('no face');
    expect(signals.saveFacial).not.toHaveBeenCalled();
  });

  it('face: refuses to analyse anything when the patient switched the camera off', async () => {
    prisma.user.findUnique.mockResolvedValue({ cameraAnalysisEnabled: false });
    await expect(service.analyzeFace('u1', 'SU1H')).rejects.toThrow(/switched off/);
    expect(ml.analyzeFace).not.toHaveBeenCalled();
    expect(signals.saveFacial).not.toHaveBeenCalled();
  });

  it('voice: returns the id of the stored text signal so the transcript can be corrected', async () => {
    ml.analyzeVoice.mockResolvedValue(voice('en'));
    signals.saveText.mockResolvedValue('sig-1');
    await expect(service.analyzeVoice('u1', 'QUJD')).resolves.toMatchObject({ textSignalId: 'sig-1' });
  });

  describe('transcript correction', () => {
    it('re-analyses the corrected text and replaces the original signal', async () => {
      signals.findOwnVoiceText.mockResolvedValue({ crisisFlag: false });
      const r = await service.correctVoiceTranscript('u1', 'sig-1', 'I have been feeling tired lately', 'en');
      expect(text.analyze).toHaveBeenCalledWith('u1', 'I have been feeling tired lately', 'en');
      expect(signals.replaceText).toHaveBeenCalledWith('sig-1', textResult, 'voice');
      expect(r).toMatchObject({ corrected: true, transcript: 'I have been feeling tired lately' });
    });
    it('never lets a correction remove a crisis flag raised by the original transcript', async () => {
      signals.findOwnVoiceText.mockResolvedValue({ crisisFlag: true });
      const r = await service.correctVoiceTranscript('u1', 'sig-1', 'all fine');
      expect(r.textAnalysis.crisisFlag).toBe(true);
      expect(signals.replaceText).toHaveBeenCalledWith('sig-1', expect.objectContaining({ crisisFlag: true }), 'voice');
    });
    it("refuses another user's, an old or a typed-text signal (404)", async () => {
      signals.findOwnVoiceText.mockResolvedValue(null);
      await expect(service.correctVoiceTranscript('u1', 'sig-x', 'hello there')).rejects.toThrow(/can no longer be corrected/);
      expect(signals.replaceText).not.toHaveBeenCalled();
    });
  });

  it('transcribe: returns the text only, stores and scores nothing, but flags crisis words', async () => {
    ml.analyzeVoice.mockResolvedValue({ ...voice('en'), transcript: 'I want to die' });
    await expect(service.transcribe('QUJD')).resolves.toEqual({ transcript: 'I want to die', language: 'en', crisisFlag: true });
    expect(text.analyze).not.toHaveBeenCalled();
    expect(signals.saveText).not.toHaveBeenCalled();
    expect(signals.saveVoice).not.toHaveBeenCalled();
  });
});
