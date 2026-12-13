import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { CreateUserDto } from '../user/dto/create-user.dto';
import { UserService } from 'src/user/user.service';
import { hash, verify } from 'argon2';
import { AuthJwtPayload } from 'src/types/auth-jwtPayload';
import { JwtService } from '@nestjs/jwt';
import refreshConfig from './config/refresh.config';
import type { ConfigType } from '@nestjs/config';
import { Role } from 'src/types/enums';
import { assertRealisticEmail } from 'src/common/email-check';
import { PendingSignupService } from './pending-signup.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { EMAIL_NOT_VERIFIED, EmailVerificationService } from './email-verification.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly userService: UserService,
    private readonly jwtService: JwtService,
    @Inject(refreshConfig.KEY)
    private refreshTokenConfig: ConfigType<typeof refreshConfig>,
    private readonly emailVerification: EmailVerificationService,
    private readonly pendingSignups: PendingSignupService,
    private readonly prisma: PrismaService,
  ) {}

  async registerUser(createUserDto: CreateUserDto) {
    const user = await this.userService.findByEmail(createUserDto.email);
    if (user) return this.resumeSignup(user, createUserDto);
    await assertRealisticEmail(createUserDto.email);
    // No account yet: it is created when the emailed code is entered (PendingSignupService).
    return this.pendingSignups.start(createUserDto);
  }

  /**
   * Someone signed up, left before entering the code, and is signing up again.
   * With the same password and role they carry on to the code screen; nothing on
   * the account is changed, so knowing the address alone gives no way into it.
   */
  private async resumeSignup(user: NonNullable<Awaited<ReturnType<UserService['findByEmail']>>>, dto: CreateUserDto) {
    const unfinished =
      !user.emailVerifiedAt &&
      user.isActive &&
      user.role === (dto.role ?? Role.PATIENT) &&
      !!user.password &&
      !!dto.password &&
      (await verify(user.password, dto.password));
    if (!unfinished) throw new ConflictException('An account with this email already exists. Please sign in instead.');
    await this.emailVerification.sendTo(user);
    const { id, email, name, role, profileImage, phone, isActive, createdAt } = user;
    return { id, email, name, role, profileImage, phone, isActive, createdAt, verificationRequired: true };
  }

  async validateLocalUser(
    email: string,
    password: string,
  ): Promise<{ id: string; name: string; role: Role }> {
    const user = await this.userService.findByEmail(email);
    if (!user) {
      if (await this.pendingSignups.matches(email, password)) this.refuseUnverified();
      throw new UnauthorizedException('User not found');
    }
    if (!user.password)
      throw new UnauthorizedException(
        'This account uses Google login. Please sign in with Google.',
      );
    const isPasswordMatched = await verify(user.password, password);
    if (!isPasswordMatched)
      throw new UnauthorizedException('Invalid credentials');
    // Checked only after the password, so this never reveals whether an address has an account.
    if (!user.emailVerifiedAt && user.role !== Role.ADMIN) {
      this.refuseUnverified();
    }
    return { id: user.id, name: user.name, role: user.role };
  }

  private refuseUnverified(): never {
    throw new ForbiddenException({
      code: EMAIL_NOT_VERIFIED,
      message: 'Please verify your email first: enter the 6-digit code we sent you, or ask for a new one.',
    });
  }

  async login(userId: string, name?: string, role?: Role) {
    const { accessToken, refreshToken } = await this.generateTokens(
      userId,
      role,
    );
    const hashedRT = await hash(refreshToken);
    await this.userService.updateHashedRefreshToken(userId, hashedRT);
    return { id: userId, name, role, accessToken, refreshToken };
  }

  async generateTokens(userId: string, role?: Role) {
    const payload: AuthJwtPayload = { sub: userId, role: role ?? Role.PATIENT };
    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload),
      this.jwtService.signAsync(payload, this.refreshTokenConfig),
    ]);
    return { accessToken, refreshToken };
  }

  async validateJwtUser(userId: string) {
    const user = await this.userService.findOne(userId);
    if (!user) throw new UnauthorizedException('User not found');
    return { id: user.id, name: user.name, role: user.role };
  }

  async validateRefreshToken(userId: string, refreshToken: string) {
    const user = await this.userService.findOne(userId);
    if (!user) throw new UnauthorizedException('User not found');
    if (!user.hashedRefreshToken)
      throw new UnauthorizedException('No refresh token found');
    const refreshTokenMatched = await verify(
      user.hashedRefreshToken,
      refreshToken,
    );
    if (!refreshTokenMatched)
      throw new UnauthorizedException('Invalid refresh token');
    return { id: user.id, name: user.name, role: user.role };
  }

  async refreshToken(userId: string, name: string, role: Role) {
    const { accessToken, refreshToken } = await this.generateTokens(
      userId,
      role,
    );
    const hashedRT = await hash(refreshToken);
    await this.userService.updateHashedRefreshToken(userId, hashedRT);
    return { id: userId, name, accessToken, refreshToken };
  }

  /** Google has verified the address, so the account counts as email-verified. */
  async validateGoogleUser(googleUser: CreateUserDto) {
    const existing = await this.userService.findByEmail(googleUser.email);
    const user = existing ?? (await this.userService.create(googleUser));
    if (!existing?.emailVerifiedAt) {
      await this.prisma.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } });
    }
    return user;
  }

  signOut(userId: string) {
    return this.userService.updateHashedRefreshToken(userId, null);
  }
}