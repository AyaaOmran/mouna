import { Body, Controller, Get, Param, Patch, Post, Put, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { adminActor } from '../activity-log.service.js';
import { UserRole } from '../entities/user.entity.js';
import {
  ActivityLogListQuery,
  AdminCreateInput,
  AdminIdParam,
  AdminListQuery,
  AdminUpdateInput,
  PermissionAssignment,
} from './super-admin.dto.js';
import { SuperAdminService } from './super-admin.service.js';

@ApiTags('Super Admin')
@ApiBearerAuth()
@Roles(UserRole.SUPER_ADMIN)
@Controller('super-admin')
export class SuperAdminController {
  constructor(private readonly superAdmin: SuperAdminService) {}

  @Get('admins')
  @ApiOperation({ operationId: 'superListAdmins', summary: 'List admins' })
  @ApiResponse({ status: 200, description: 'Admins.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  @ApiResponse({ status: 422, description: 'Validation error.' })
  listAdmins(@Query() query: AdminListQuery) {
    return this.superAdmin.listAdmins(query);
  }

  @Post('admins')
  @ApiOperation({ operationId: 'superCreateAdmin', summary: 'Add an admin' })
  @ApiResponse({ status: 201, description: 'Created (`role = admin`).' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  @ApiResponse({ status: 409, description: 'Conflict.' })
  @ApiResponse({ status: 422, description: 'Validation error.' })
  createAdmin(@Body() input: AdminCreateInput, @Req() request: Request) {
    return this.superAdmin.createAdmin(input, adminActor(request).id);
  }

  @Get('admins/:adminId')
  @ApiOperation({ operationId: 'superGetAdmin', summary: 'Get an admin with permissions' })
  @ApiResponse({ status: 200, description: 'Admin.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  @ApiResponse({ status: 404, description: 'Not found.' })
  getAdmin(@Param() params: AdminIdParam) {
    return this.superAdmin.getAdmin(params.adminId);
  }

  @Patch('admins/:adminId')
  @ApiOperation({ operationId: 'superUpdateAdmin', summary: 'Edit or suspend / reactivate an admin' })
  @ApiResponse({ status: 200, description: 'Updated.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  @ApiResponse({ status: 404, description: 'Not found.' })
  @ApiResponse({ status: 409, description: 'Conflict.' })
  @ApiResponse({ status: 422, description: 'Validation error.' })
  updateAdmin(@Param() params: AdminIdParam, @Body() input: AdminUpdateInput, @Req() request: Request) {
    return this.superAdmin.updateAdmin(params.adminId, input, adminActor(request).id);
  }

  @Put('admins/:adminId/permissions')
  @ApiOperation({ operationId: 'superSetAdminPermissions', summary: "Replace an admin's permissions" })
  @ApiResponse({ status: 200, description: 'Replaced.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  @ApiResponse({ status: 404, description: 'Not found.' })
  @ApiResponse({ status: 422, description: 'Validation error.' })
  setAdminPermissions(@Param() params: AdminIdParam, @Body() input: PermissionAssignment, @Req() request: Request) {
    return this.superAdmin.setAdminPermissions(params.adminId, input, adminActor(request).id);
  }

  @Get('permissions')
  @ApiOperation({ operationId: 'superListPermissions', summary: 'Permission catalogue' })
  @ApiResponse({ status: 200, description: 'Permissions.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  listPermissions() {
    return this.superAdmin.listPermissions();
  }

  @Get('settings/system')
  @ApiOperation({ operationId: 'superGetSystemSettings', summary: 'Get all system settings' })
  @ApiResponse({ status: 200, description: 'Settings.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  getSystemSettings() {
    return this.superAdmin.getSystemSettings();
  }

  @Get('payment-methods')
  @ApiOperation({ operationId: 'superListPaymentMethods', summary: 'List all payment methods (incl. inactive)' })
  @ApiResponse({ status: 200, description: 'Methods.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  listPaymentMethods() {
    return this.superAdmin.listPaymentMethods();
  }

  @Get('activity-logs')
  @ApiOperation({ operationId: 'superListActivityLogs', summary: 'Admin activity log (newest first)' })
  @ApiResponse({ status: 200, description: 'Entries.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  @ApiResponse({ status: 422, description: 'Validation error.' })
  listActivityLogs(@Query() query: ActivityLogListQuery) {
    return this.superAdmin.listActivityLogs(query);
  }
}
