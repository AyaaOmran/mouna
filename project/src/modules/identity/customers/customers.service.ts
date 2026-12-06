import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, IsNull, type Repository } from 'typeorm';
import type { AuthenticatedRequestUser } from '../../../common/guards/jwt-auth.guard.js';
import { pageResult } from '../../../common/pagination.js';
import { toDeliveryZoneResponse } from '../../delivery/delivery-reference.mapper.js';
import { Address } from '../entities/address.entity.js';
import { User, UserRole } from '../entities/user.entity.js';

export class CustomerListQuery {
  q?: string;
  page = 1;
  limit = 20;
}

@Injectable()
export class CustomersService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Address) private readonly addresses: Repository<Address>,
  ) {}

  async list(query: CustomerListQuery) {
    const page = Math.max(1, Number.isInteger(query.page) ? query.page : 1);
    const limit = Math.min(100, Math.max(1, Number.isInteger(query.limit) ? query.limit : 20));
    const q = query.q?.trim();

    const where = q
      ? [
          { role: UserRole.CUSTOMER, first_name: ILike(`%${q}%`) },
          { role: UserRole.CUSTOMER, last_name: ILike(`%${q}%`) },
          { role: UserRole.CUSTOMER, phone: ILike(`%${q}%`) },
        ]
      : { role: UserRole.CUSTOMER };

    const [rows, total] = await this.users.findAndCount({
      select: {
        id: true,
        role: true,
        first_name: true,
        last_name: true,
        phone: true,
        status: true,
        created_at: true,
        updated_at: true,
      },
      where,
      order: { created_at: 'DESC', id: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    const data = rows.map((row) => ({
      id: String(row.id),
      role: row.role,
      first_name: row.first_name,
      last_name: row.last_name,
      phone: row.phone,
      status: row.status,
      created_at: row.created_at,
      updated_at: row.updated_at,
    }));
    return pageResult(data, page, limit, total);
  }

  async detail(customerId: number, _caller: AuthenticatedRequestUser) {
    const user = await this.users.findOne({
      select: {
        id: true,
        role: true,
        first_name: true,
        last_name: true,
        phone: true,
        status: true,
        created_at: true,
        updated_at: true,
      },
      where: { id: customerId, role: UserRole.CUSTOMER },
    });
    if (!user) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'العميل غير موجود.' });
    }

    const addresses = await this.addresses.find({
      where: { user_id: customerId, deleted_at: IsNull() },
      relations: { delivery_zone: true },
      order: { is_default: 'DESC', id: 'ASC' },
    });

    return {
      id: String(user.id),
      role: user.role,
      first_name: user.first_name,
      last_name: user.last_name,
      phone: user.phone,
      status: user.status,
      created_at: user.created_at,
      updated_at: user.updated_at,
      addresses: addresses.map((address) => ({
        id: String(address.id),
        delivery_zone_id: String(address.delivery_zone_id),
        delivery_zone: address.delivery_zone
          ? toDeliveryZoneResponse(address.delivery_zone)
          : undefined,
        city: address.city,
        street: address.street,
        access_details: address.access_details,
        phone: address.phone,
        is_default: address.is_default,
        created_at: address.created_at,
        updated_at: address.updated_at,
      })),
    };
  }
}
