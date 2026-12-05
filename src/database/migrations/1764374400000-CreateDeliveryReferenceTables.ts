//test
import {
  MigrationInterface,
  QueryRunner,
  Table,
  TableCheck,
} from 'typeorm';

export class CreateDeliveryReferenceTables1764374400000
  implements MigrationInterface
{
  name = 'CreateDeliveryReferenceTables1764374400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.createTable(
      new Table({
        name: 'delivery_zones',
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
            name: 'fee',
            type: 'numeric',
            precision: 10,
            scale: 2,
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
            name: 'CHK_delivery_zones_fee_nonneg',
            expression: '"fee" >= 0',
          }),
        ],
      }),
      true,
    );

    await queryRunner.createTable(
      new Table({
        name: 'delivery_periods',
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
            name: 'start_time',
            type: 'time',
            isNullable: false,
          },
          {
            name: 'end_time',
            type: 'time',
            isNullable: false,
          },
        ],
        checks: [
          new TableCheck({
            name: 'CHK_delivery_periods_time_order',
            expression: '"start_time" < "end_time"',
          }),
        ],
      }),
      true,
    );

    await queryRunner.createTable(
      new Table({
        name: 'shipping_countries',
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
            name: 'fee',
            type: 'numeric',
            precision: 10,
            scale: 2,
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
            name: 'CHK_shipping_countries_fee_nonneg',
            expression: '"fee" >= 0',
          }),
        ],
      }),
      true,
    );

    await queryRunner.createTable(
      new Table({
        name: 'delivery_settings',
        columns: [
          {
            name: 'id',
            type: 'integer',
            isPrimary: true,
            isGenerated: false,
          },
          {
            name: 'min_preparation_hours',
            type: 'integer',
            isNullable: false,
          },
          {
            name: 'updated_at',
            type: 'timestamptz',
            isNullable: false,
            default: 'CURRENT_TIMESTAMP',
          },
        ],
        checks: [
          new TableCheck({
            name: 'CHK_delivery_settings_singleton_id',
            expression: 'id = 1',
          }),
          new TableCheck({
            name: 'CHK_delivery_settings_min_preparation_hours_nonneg',
            expression: '"min_preparation_hours" >= 0',
          }),
        ],
      }),
      true,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('delivery_settings', true);
    await queryRunner.dropTable('shipping_countries', true);
    await queryRunner.dropTable('delivery_periods', true);
    await queryRunner.dropTable('delivery_zones', true);
  }
}