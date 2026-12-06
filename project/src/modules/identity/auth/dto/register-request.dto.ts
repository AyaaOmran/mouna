import { Equals, IsString, Length, Validate } from 'class-validator';
import type { ValidationArguments, ValidatorConstraintInterface } from 'class-validator';
import { ValidatorConstraint } from 'class-validator';

@ValidatorConstraint({ name: 'passwordsMatch', async: false })
class PasswordsMatchConstraint implements ValidatorConstraintInterface {
  validate(confirmPassword: string, args: ValidationArguments): boolean {
    const dto = args.object as { password?: string };
    return typeof dto.password === 'string' && confirmPassword === dto.password;
  }

  defaultMessage(): string {
    return 'confirm_password must equal password';
  }
}

export class RegisterRequest {
  @IsString()
  @Length(1, 100)
  first_name!: string;

  @IsString()
  @Length(1, 100)
  last_name!: string;

  @IsString()
  @Length(6, 20)
  phone!: string;

  @IsString()
  @Length(8, 128)
  password!: string;

  @IsString()
  @Validate(PasswordsMatchConstraint)
  confirm_password!: string;

  @Equals(true)
  accept_terms!: true;
}
