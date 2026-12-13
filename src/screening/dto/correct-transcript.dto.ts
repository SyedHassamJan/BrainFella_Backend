import { IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';

/** The patient's corrected version of what the speech-to-text model heard. */
export class CorrectTranscriptDto {
  /** `textSignalId` from the analyze-voice response. */
  @IsUUID()
  signalId: string;

  @IsString()
  @MinLength(3)
  @MaxLength(5000)
  transcript: string;

  @IsOptional()
  @Matches(/^[a-z]{2,3}$/)
  language?: string;
}
