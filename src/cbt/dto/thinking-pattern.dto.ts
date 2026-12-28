import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class ThinkingPatternDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  thought: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  situation?: string;
}
