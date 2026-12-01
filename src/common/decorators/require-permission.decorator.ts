import { SetMetadata } from '@nestjs/common';
import type { PermissionKeyInput } from '../auth/permission-key.enum.js';

export const REQUIRE_PERMISSION_KEY = 'requirePermission';
export const RequirePermission = (...keys: PermissionKeyInput[]) =>
  SetMetadata(REQUIRE_PERMISSION_KEY, keys);
