import { IsString, IsEmail, IsOptional, IsIn, Length, IsBoolean, MinLength, MaxLength } from 'class-validator';
import { Role } from 'src/types/enums';

/**
 * Roles anyone may sign up as. Admins are never self-registered; a GUARDIAN
 * account additionally needs a valid invite code from a patient.
 */
export const SELF_SIGNUP_ROLES = [Role.PATIENT, Role.THERAPIST, Role.GUARDIAN] as const;

export class CreateUserDto {
  @IsString()
  name: string;

  @IsEmail()
  email: string;

  @IsOptional()
  @IsString()
  @MinLength(8, { message: 'Use at least 8 characters' })
  @MaxLength(128)
  password?: string;

  /**
   * The person ticked the sign-up agreement, which says that chat messages and
   * written entries are processed by external AI services. Recorded as a
   * PRIVACY_TERMS consent row; never stored on the user.
   */
  @IsOptional()
  @IsBoolean()
  acceptTerms?: boolean;

  /** Defaults to PATIENT. A THERAPIST starts unverified until an admin approves their application. */
  @IsOptional()
  @IsIn(SELF_SIGNUP_ROLES)
  role?: (typeof SELF_SIGNUP_ROLES)[number];

  /** Required when role is GUARDIAN: the code the patient shared. */
  @IsOptional()
  @IsString()
  @Length(6, 20)
  inviteCode?: string;
}
