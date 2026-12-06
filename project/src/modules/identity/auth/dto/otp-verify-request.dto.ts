import { IsString, Length, Matches } from 'class-validator';

export class OtpVerifyRequest {
  @IsString()
  @Length(6, 20)
  phone!: string;

  @IsString()
  @Length(6, 6)
  @Matches(/^\d{6}$/)
  code!: string;
}
