import {
  Controller,
  Delete,
  Get,
  Patch,
  Post,
  Body,
  Request,
  UseGuards,
} from '@nestjs/common';
import { UserService } from './user.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from 'src/types/enums';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { SetGuardianDto } from './dto/set-guardian.dto';
import { AccountService } from './account.service';
import { DeleteAccountDto, UpdatePreferencesDto } from './dto/account.dto';

@UseGuards(JwtAuthGuard)
@Controller('user')
export class UserController {
  constructor(
    private readonly userService: UserService,
    private readonly accountService: AccountService,
  ) {}

  /** Privacy settings: currently the optional camera input. */
  @Roles(Role.PATIENT)
  @UseGuards(RolesGuard)
  @Patch('preferences')
  updatePreferences(@Request() req, @Body() dto: UpdatePreferencesDto) {
    return this.accountService.setCameraAnalysis(req.user.id, dto.cameraAnalysisEnabled);
  }

  /** A copy of everything stored about the signed-in user (JSON). */
  @Get('me/export')
  exportMyData(@Request() req) {
    return this.accountService.exportData(req.user.id);
  }

  /** Permanently delete the signed-in patient's or guardian's account. */
  @Delete('me')
  deleteMyAccount(@Request() req, @Body() dto: DeleteAccountDto) {
    return this.accountService.deleteAccount(req.user.id, dto);
  }

  @Get('profile')
  getProfile(@Request() req) {
    return this.userService.getProfile(req.user.id);
  }

  @Patch('profile')
  updateProfile(@Request() req, @Body() dto: UpdateProfileDto) {
    return this.userService.updateProfile(req.user.id, dto);
  }

  @Roles(Role.PATIENT)
  @UseGuards(RolesGuard)
  @Post('guardian')
  setGuardian(@Request() req, @Body() dto: SetGuardianDto) {
    return this.userService.setGuardian(req.user.id, dto);
  }

  @Roles(Role.THERAPIST)
  @UseGuards(RolesGuard)
  @Get('patients')
  getPatients(@Request() req) {
    return this.userService.getTherapistPatients(req.user.id);
  }

  /** The patient finished or skipped the mobile guided tour; it is not shown again. */
  @Post('onboarding/complete')
  completeOnboarding(@Request() req) {
    return this.userService.completeOnboarding(req.user.id);
  }

  @Roles(Role.ADMIN)
  @UseGuards(RolesGuard)
  @Get('all')
  getAllUsers() {
    return this.userService.getAllUsers();
  }
}