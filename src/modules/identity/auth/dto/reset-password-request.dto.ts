import { IsString, Length, Validate } from 'class-validator';
import type { ValidationArguments, ValidatorConstraintInterface } from 'class-validator';
import { ValidatorConstraint } from 'class-validator';

@ValidatorConstraint({ name: 'resetPasswordsMatch', async: false })
class ResetPasswordsMatchConstraint implements ValidatorConstraintInterface {
  validate(confirmPassword: string, args: ValidationArguments): boolean {
    const dto = args.object as { password?: string };
    return typeof dto.password === 'string' && confirmPassword === dto.password;
  }
}

export class ResetPasswordRequest {
  @IsString()
  reset_token!: string;

  @IsString()
  @Length(8, 128)
  password!: string;

  @IsString()
  @Validate(ResetPasswordsMatchConstraint)
  confirm_password!: string;
}
