import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdatePreferencesDto {
  /** Optional camera (facial-expression) input. Off: no image is analysed and facial signals carry no weight. */
  @IsBoolean()
  cameraAnalysisEnabled: boolean;
}

export class DeleteAccountDto {
  /** Required for password accounts. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  password?: string;

  /** Must be exactly "DELETE". */
  @IsString()
  @MaxLength(10)
  confirm: string;
}
