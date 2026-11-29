import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccountController } from './account/account.controller.js';
import { AccountService } from './account/account.service.js';
import { AddressesController } from './addresses/addresses.controller.js';
import { AddressesService } from './addresses/addresses.service.js';
import { AuthController } from './auth/auth.controller.js';
import { AuthService } from './auth/auth.service.js';
import { CustomersController } from './customers/customers.controller.js';
import { CustomersService } from './customers/customers.service.js';
import { OtpChallenge } from './entities/otp-challenge.entity.js';
import { Permission } from './entities/permission.entity.js';
import { RefreshToken } from './entities/refresh-token.entity.js';
import { SystemSetting } from './entities/system-setting.entity.js';
import { UserPermission } from './entities/user-permission.entity.js';
import { User } from './entities/user.entity.js';
import { SuperAdminController } from './super-admin/super-admin.controller.js';
import { SuperAdminService } from './super-admin/super-admin.service.js';
import { ActivityLog } from './entities/activity-log.entity.js';
import { Notification } from './entities/notification.entity.js';
import { PasswordService } from './auth/password.service.js';
import { TokenService } from './auth/token.service.js';
import { OtpService } from './auth/otp.service.js';
import { ConfiguredSmsSender } from './auth/configured-sms-sender.js';
import { smsSenderProvider } from './auth/sms-sender.provider.js';
import { UltraMsgSmsSender } from './auth/ultramsg-sms-sender.js';

@Module({
  imports: [
    JwtModule.register({}),
    TypeOrmModule.forFeature([
      User,
      Permission,
      UserPermission,
      RefreshToken,
      OtpChallenge,
      SystemSetting,
      ActivityLog,
      Notification,
    ]),
  ],
  controllers: [
    AuthController,
    AccountController,
    AddressesController,
    CustomersController,
    SuperAdminController,
  ],
  providers: [
    AuthService,
    AccountService,
    AddressesService,
    CustomersService,
    SuperAdminService,
    PasswordService,
    TokenService,
    OtpService,
    ConfiguredSmsSender,
    UltraMsgSmsSender,
    smsSenderProvider,
  ],
})
export class IdentityModule {}
