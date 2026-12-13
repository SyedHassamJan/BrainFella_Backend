import { IsEmail, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class ForgotPasswordDto {
  @IsEmail()
  @MaxLength(254)
  email: string;
}

export class ResetPasswordDto {
  @IsEmail()
  @MaxLength(254)
  email: string;

  @Matches(/^\d{6}$/, { message: 'The code is the 6 digits from the email' })
  code: string;

  @IsString()
  @MinLength(8, { message: 'Use at least 8 characters' })
  @MaxLength(128)
  newPassword: string;
}

export class VerifyEmailDto {
  @IsEmail()
  @MaxLength(254)
  email: string;

  @Matches(/^\d{6}$/, { message: 'The code is the 6 digits from the email' })
  code: string;
}

export class GoogleExchangeDto {
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{20,100}$/)
  code: string;
}
