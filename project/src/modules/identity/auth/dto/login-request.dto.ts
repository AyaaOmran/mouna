import { IsString, Length } from 'class-validator';

export class LoginRequest {
  @IsString()
  @Length(6, 20)
  phone!: string;

  @IsString()
  password!: string;
}
