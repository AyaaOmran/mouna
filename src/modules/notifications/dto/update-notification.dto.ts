import { Equals } from 'class-validator';

export class UpdateNotificationDto {
  @Equals('read')
  status!: 'read';
}
