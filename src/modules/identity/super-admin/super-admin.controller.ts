import { Controller } from '@nestjs/common';
import { Roles } from '../../../common/decorators/roles.decorator.js';

@Roles('super_admin')
@Controller('super-admin')
export class SuperAdminController {}
