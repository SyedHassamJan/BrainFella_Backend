import { IsEnum, IsInt, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';
import { EmotionLabel } from 'src/types/enums';

export class CreateMoodDto {
  @IsEnum(EmotionLabel)
  mood: EmotionLabel;

  @IsInt()
  @Min(1)
  @Max(10)
  intensity: number;

  @IsOptional()
  @IsString()
  note?: string;

  /** Energy today, 1 (very low) to 10 (very high). Optional; used by the bipolar pathway chart. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  energy?: number;

  /** Hours slept last night (0-24, halves allowed). Optional. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(0)
  @Max(24)
  sleepHours?: number;
}
