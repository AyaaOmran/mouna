import { SetMetadata } from '@nestjs/common';

export const REQUIRE_PERMISSION_KEY = 'requirePermission';
export const RequirePermission = (...keys: string[]) => SetMetadata(REQUIRE_PERMISSION_KEY, keys);
