import { Module } from '@nestjs/common';
import { UserService } from './user.service';
import { UserController } from './user.controller';
import { AccountService } from './account.service';

@Module({
  controllers: [UserController],
  providers: [UserService, AccountService],
  exports: [UserService],
})
export class UserModule {}
