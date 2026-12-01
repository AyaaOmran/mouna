import { IsString, Length } from 'class-validator';

export class PhoneRequest {
  @IsString()
  @Length(6, 20)
  phone!: string;
}
