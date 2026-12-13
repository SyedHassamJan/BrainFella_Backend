import {
  UnauthorizedException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Post,
  Req,
  Request,
  Res,
  UseGuards,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { CreateUserDto } from '../user/dto/create-user.dto';
import { LocalAuthGuard } from './guards/local-auth/local-auth.guard';
import { JwtAuthGuard } from './guards/jwt-auth/jwt-auth.guard';
import { RefreshAuthGuard } from './guards/refresh-auth/refresh-auth.guard';
import { GoogleAuthGuard } from './guards/goggle-auth/goggle-auth.guard';
import type { Response } from 'express';
import { Roles } from './decorators/roles.decorator';
import { RolesGuard } from './guards/roles/roles.guard';
import { Role } from 'src/types/enums';
import { Throttle } from '@nestjs/throttler';
import { PasswordResetService } from './password-reset.service';
import { ForgotPasswordDto, GoogleExchangeDto, ResetPasswordDto, VerifyEmailDto } from './dto/password-reset.dto';
import { GoogleExchangeService } from './google-exchange.service';
import { PendingSignupService } from './pending-signup.service';
import { appRedirectFromState } from './guards/goggle-auth/goggle-auth.guard';

/** Per-IP limits on the endpoints that take a secret (on top of the global limit in AppModule). */
const MINUTE = 60_000;
const STRICT = { default: { limit: 10, ttl: MINUTE } };
const RESET_LIMIT = { default: { limit: 5, ttl: 15 * MINUTE } };

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly passwordReset: PasswordResetService,
    private readonly pendingSignups: PendingSignupService,
    private readonly googleExchange: GoogleExchangeService,
  ) {}

  /** Confirms the address of a new account with the 6-digit code from the sign-up email. */
  @Throttle(RESET_LIMIT)
  @Post('verify-email')
  verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.pendingSignups.verify(dto.email, dto.code);
  }

  /** Sends a new verification code. Always the same reply. */
  @Throttle(RESET_LIMIT)
  @Post('resend-verification')
  resendVerification(@Body() dto: ForgotPasswordDto) {
    return this.pendingSignups.resend(dto.email);
  }

  /** Swaps the one-time code from the Google redirect for tokens (web and mobile). */
  @Throttle(STRICT)
  @Post('google/exchange')
  googleExchangeCode(@Body() dto: GoogleExchangeDto) {
    const user = this.googleExchange.consume(dto.code);
    if (!user) throw new UnauthorizedException('This sign-in link has expired. Please try again.');
    return this.authService.login(user.userId, user.name, user.role);
  }

  /** Emails a one-time 6-digit code. Always the same reply, whether or not the account exists. */
  @Throttle(RESET_LIMIT)
  @Post('forgot-password')
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.passwordReset.request(dto.email);
  }

  /** Sets a new password with the emailed code, and signs the account out everywhere. */
  @Throttle(RESET_LIMIT)
  @Post('reset-password')
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.passwordReset.reset(dto.email, dto.code, dto.newPassword);
  }

  @Throttle(STRICT)
  @Post('signup')
  registerUser(@Body() createUserDto: CreateUserDto) {
    return this.authService.registerUser(createUserDto);
  }

  /** Patients, therapists and guardians. Admins must use the separate admin sign-in. */
  @Throttle(STRICT)
  @UseGuards(LocalAuthGuard)
  @Post('signin')
  login(@Request() req) {
    if (req.user.role === Role.ADMIN) {
      throw new ForbiddenException('Administrators sign in on the admin login page.');
    }
    return this.authService.login(req.user.id, req.user.name, req.user.role);
  }

  /** The admin login page's endpoint: only ADMIN accounts get tokens here. */
  @Throttle(STRICT)
  @UseGuards(LocalAuthGuard)
  @Post('admin/signin')
  adminLogin(@Request() req) {
    if (req.user.role !== Role.ADMIN) {
      throw new ForbiddenException('This sign-in is for administrators only.');
    }
    return this.authService.login(req.user.id, req.user.name, req.user.role);
  }

  @Roles(Role.ADMIN, Role.THERAPIST)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get('protected')
  getAll(@Request() req) {
    return {
      message: `Now you can access this protected API. User ID: ${req.user.id}, Role: ${req.user.role}`,
    };
  }

  @UseGuards(RefreshAuthGuard)
  @Post('refresh')
  refreshToken(@Request() req) {
    return this.authService.refreshToken(
      req.user.id,
      req.user.name,
      req.user.role,
    );
  }

  @UseGuards(GoogleAuthGuard)
  @Get('google/login')
  googleLogin() {}

  @UseGuards(GoogleAuthGuard)
  @Get('google/callback')
  googleCallback(@Request() req, @Res() res: Response) {
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
    const appRedirect = appRedirectFromState(req.query?.state);
    const back = (base: string, params: Record<string, string>) =>
      res.redirect(`${base}${base.includes('?') ? '&' : '?'}${new URLSearchParams(params).toString()}`);

    // Admins only sign in with a password on the admin login page.
    if (req.user.role === Role.ADMIN) {
      return appRedirect ? back(appRedirect, { error: 'admin' }) : res.redirect(`${frontendUrl}/admin/login?error=google`);
    }
    // No tokens in the URL: a one-time code the client exchanges (POST /auth/google/exchange).
    const code = this.googleExchange.create({ id: req.user.id, name: req.user.name, role: req.user.role });
    return appRedirect ? back(appRedirect, { code }) : back(`${frontendUrl}/callback`, { code });
  }

  @UseGuards(JwtAuthGuard)
  @Post('signout')
  signOut(@Req() req) {
    return this.authService.signOut(req.user.id);
  }
}