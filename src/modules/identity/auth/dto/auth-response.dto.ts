export type AuthUserRole = 'customer' | 'admin' | 'super_admin';
export type AuthUserStatus = 'active' | 'disabled';

export interface AuthUserDto {
  id: string;
  role: AuthUserRole;
  first_name: string;
  last_name: string;
  phone: string;
  status: AuthUserStatus;
  created_at: string;
  updated_at: string;
}

export class AuthResponse {
  access_token!: string;
  refresh_token!: string;
  token_type!: 'Bearer';
  user!: AuthUserDto;
}
