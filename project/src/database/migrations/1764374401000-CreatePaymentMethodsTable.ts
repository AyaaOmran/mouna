import {
  MigrationInterface,
  QueryRunner,
  Table,
  TableCheck,
} from 'typeorm';

export class CreatePaymentMethodsTable1764374401000
  implements MigrationInterface
{
  name = 'CreatePaymentMethodsTable1764374401000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.createTable(
      new Table({
        name: 'payment_methods',
        columns: [
          {
            name: 'id',
            type: 'integer',
            isPrimary: true,
            isGenerated: true,
            generationStrategy: 'increment',
          },
          {
            name: 'name',
            type: 'varchar',
            length: '255',
            isUnique: true,
            isNullable: false,
          },
          {
            name: 'type',
            type: 'varchar',
            length: '32',
            isNullable: false,
          },
          {
            name: 'is_active',
            type: 'boolean',
            isNullable: false,
            default: true,
          },
        ],
        checks: [
          new TableCheck({
            name: 'CHK_payment_methods_type',
            expression: `"type" IN ('cash_on_delivery', 'electronic')`,
          }),
        ],
      }),
      true,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('payment_methods', true);
  }
}