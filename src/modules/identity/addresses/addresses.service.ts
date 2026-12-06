import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DataSource, EntityManager, IsNull } from 'typeorm';
import { City } from '../../delivery/entities/city.entity.js';
import { DeliveryZone } from '../../delivery/entities/delivery-zone.entity.js';
import { Address } from '../entities/address.entity.js';
import { User } from '../entities/user.entity.js';
import type { AddressInputDto } from './address-input.dto.js';
import type { AddressResponseDto } from './address-response.dto.js';


@Injectable()
export class AddressesService {
  constructor(private readonly dataSource: DataSource) {}

  async list(userId: number): Promise<AddressResponseDto[]> {
    const rows = await this.dataSource.getRepository(Address).find({
      where: { user_id: userId, deleted_at: IsNull() },
      relations: { delivery_zone: true },
      order: { is_default: 'DESC', id: 'ASC' },
    });
    return rows.map((row) => this.map(row));
  }

  async get(userId: number, addressId: number): Promise<AddressResponseDto> {
    const row = await this.dataSource.getRepository(Address).findOne({
      where: { id: addressId, user_id: userId, deleted_at: IsNull() },
      relations: { delivery_zone: true },
    });
    if (!row) throw this.notFound();
    return this.map(row);
  }

  async create(userId: number, input: AddressInputDto): Promise<AddressResponseDto> {
    return this.dataSource.transaction(async (manager) => {
      const user = await manager.getRepository(User).findOne({
        where: { id: userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user) throw this.notFound();

      const cityName = await this.validateCityAndZone(
        manager,
        input.city_id,
        input.delivery_zone_id,
      );
      const addresses = manager.getRepository(Address);
      const activeCount = await addresses.count({
        where: { user_id: userId, deleted_at: IsNull() },
      });
      if (activeCount >= 5) {
        throw new ConflictException({
          code: 'ADDRESS_LIMIT_REACHED',
          message: 'وصلت إلى الحد الأقصى وهو 5 عناوين نشطة.',
        });
      }

      const isDefault = input.is_default === true;
      if (isDefault) {
        await addresses.update(
          { user_id: userId, deleted_at: IsNull(), is_default: true },
          { is_default: false },
        );
      }

      const saved = await addresses.save(addresses.create({
        user_id: userId,
        delivery_zone_id: input.delivery_zone_id,
        city_id: input.city_id,
        city: cityName,
        street: input.street,
        access_details: input.access_details ?? null,
        phone: input.phone,
        is_default: isDefault,
        deleted_at: null,
      }));
      return this.map(await addresses.findOneOrFail({
        where: { id: saved.id },
        relations: { delivery_zone: true },
      }));
    });
  }

  async update(userId: number, addressId: number, input: AddressInputDto): Promise<AddressResponseDto> {
    return this.dataSource.transaction(async (manager) => {
      const user = await manager.getRepository(User).findOne({
        where: { id: userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user) throw this.notFound();

      const cityName = await this.validateCityAndZone(
        manager,
        input.city_id,
        input.delivery_zone_id,
      );
      const addresses = manager.getRepository(Address);
      // Lock the address row alone; joining relations with FOR UPDATE fails on
      // PostgreSQL once multiple nullable-side outer joins are present.
      const old = await addresses.findOne({
        where: { id: addressId, user_id: userId, deleted_at: IsNull() },
        lock: { mode: 'pessimistic_write' },
      });
      if (!old) throw this.notFound();

      const isReferenced = await this.isReferenced(manager, addressId);
      const isDefault = input.is_default === true;

      if (isDefault) {
        await addresses.update(
          { user_id: userId, deleted_at: IsNull(), is_default: true },
          { is_default: false },
        );
      }

      if (!isReferenced) {
        old.delivery_zone_id = input.delivery_zone_id;
        old.city_id = input.city_id;
        old.city = cityName;
        old.street = input.street;
        old.access_details = input.access_details ?? null;
        old.phone = input.phone;
        old.is_default = isDefault;
        const saved = await addresses.save(old);
        return this.map(await addresses.findOneOrFail({
          where: { id: saved.id },
          relations: { delivery_zone: true },
        }));
      }

      old.deleted_at = new Date();
      await addresses.save(old);
      const replacement = await addresses.save(addresses.create({
        user_id: userId,
        delivery_zone_id: input.delivery_zone_id,
        city_id: input.city_id,
        city: cityName,
        street: input.street,
        access_details: input.access_details ?? null,
        phone: input.phone,
        is_default: isDefault,
        deleted_at: null,
      }));
      return this.map(await addresses.findOneOrFail({
        where: { id: replacement.id },
        relations: { delivery_zone: true },
      }));
    });
  }

  async delete(userId: number, addressId: number): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const user = await manager.getRepository(User).findOne({
        where: { id: userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user) throw this.notFound();

      const addresses = manager.getRepository(Address);
      const address = await addresses.findOne({
        where: { id: addressId, user_id: userId, deleted_at: IsNull() },
        lock: { mode: 'pessimistic_write' },
      });
      if (!address) throw this.notFound();
      address.deleted_at = new Date();
      await addresses.save(address);
    });
  }

  private async validateCityAndZone(
    manager: EntityManager,
    cityId: number,
    zoneId: number,
  ): Promise<string> {
    const city = await manager.getRepository(City).findOne({
      where: { id: cityId },
    });
    if (!city || !city.isActive) {
      throw new UnprocessableEntityException({
        code: 'CITY_NOT_FOUND',
        message: 'المدينة غير موجودة أو غير نشطة.',
      });
    }

    const zone = await manager.getRepository(DeliveryZone).findOne({
      where: { id: zoneId },
    });
    if (!zone || !zone.isActive) {
      throw new UnprocessableEntityException({
        code: 'ZONE_NOT_FOUND',
        message: 'منطقة التوصيل غير موجودة أو غير نشطة.',
      });
    }

    if (zone.cityId !== city.id) {
      throw new UnprocessableEntityException({
        code: 'ZONE_CITY_MISMATCH',
        message: 'منطقة التوصيل لا تنتمي إلى المدينة المحددة.',
      });
    }

    return city.name;
  }

  async findActiveForCustomer(
    customerId: number,
    addressId: number,
  ): Promise<Address> {
    const address = await this.dataSource.getRepository(Address).findOne({
      where: {
        id: addressId,
        user_id: customerId,
        deleted_at: IsNull(),
      },
    });
    if (!address) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'العنصر غير موجود',
      });
    }
    return address;
  }

  private async isReferenced(manager: EntityManager, addressId: number): Promise<boolean> {
    const result = await manager.query(
      `SELECT (EXISTS (SELECT 1 FROM orders WHERE address_id = $1) OR EXISTS (SELECT 1 FROM subscriptions WHERE address_id = $1)) AS referenced`,
      [addressId],
    ) as Array<{ referenced: boolean }>;
    return result[0]?.referenced === true;
  }

  private notFound(): NotFoundException {
    return new NotFoundException({ code: 'NOT_FOUND', message: 'العنوان غير موجود.' });
  }

  private map(row: Address): AddressResponseDto {
    return {
      id: String(row.id),
      delivery_zone_id: String(row.delivery_zone_id),
      ...(row.delivery_zone && {
        delivery_zone: {
          id: String(row.delivery_zone.id),
          name: row.delivery_zone.name,
          fee: Number(row.delivery_zone.fee),
          is_active: row.delivery_zone.isActive,
          city_id: String(row.delivery_zone.cityId),
        },
      }),
      city_id: String(row.city_id),
      city: row.city,
      street: row.street,
      access_details: row.access_details,
      phone: row.phone,
      is_default: row.is_default,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }
}
