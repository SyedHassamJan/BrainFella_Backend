import { IsEnum, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { Pathway } from 'src/types/enums';

export class SendMessageDto {
  @IsUUID()
  sessionId: string;

  @IsString()
  @MinLength(1)
  // Bounds what is stored and what is sent to the external model.
  @MaxLength(4000)
  content: string;
}

export class StartSessionDto {
  /** Optional: talk through a support pathway (OCD, BIPOLAR, PSYCHOSIS). */
  @IsOptional()
  @IsEnum(Pathway)
  pathway?: Pathway;
}
