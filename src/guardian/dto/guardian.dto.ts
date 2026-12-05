import { ArrayMaxSize, IsArray, IsDateString, IsIn, IsOptional, IsString, Length, Matches } from 'class-validator';
import { GUARDIAN_PERMISSION_KEYS, OBSERVATION_CATEGORY_KEYS } from '../guardian-permissions';

export class GuardianPermissionsDto {
  @IsArray()
  @ArrayMaxSize(10)
  @IsIn(GUARDIAN_PERMISSION_KEYS, { each: true })
  permissions: string[];
}

export class AcceptInviteDto {
  @IsString()
  @Matches(/^[A-Za-z0-9\s-]{6,20}$/, { message: 'Enter the invite code exactly as you received it' })
  code: string;
}

export class GuardianObservationDto {
  @IsIn(OBSERVATION_CATEGORY_KEYS)
  category: string;

  @IsString()
  @Length(3, 2000)
  description: string;

  /** The day it was noticed (defaults to today). */
  @IsOptional()
  @IsDateString()
  observedOn?: string;
}
