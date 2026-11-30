import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, QueryFailedError, Repository } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { Category } from './entities/category.entity.js';

type CategoryInput = Pick<Category, 'name' | 'status' | 'allows_shipping'>;

// TODO(dev1): transactional ActivityLog writer accepting EntityManager, actor and entity details [PENDING-G2]
export type CategoryAudit = (manager: EntityManager, category: Category) => Promise<void>;

@Injectable()
export class CategoryService {
  constructor(
    @InjectRepository(Category) private readonly categories: Repository<Category>,
    private readonly dataSource: DataSource,
  ) {}

  listPublic(): Promise<Category[]> {
    return this.categories.find({ where: { status: 'active' }, order: { id: 'ASC' } });
  }

  listAdmin(): Promise<Category[]> {
    return this.categories.find({ order: { id: 'ASC' } });
  }

  async create(input: CategoryInput, audit: CategoryAudit): Promise<Category> {
    return this.save(input, audit);
  }

  async update(id: number, input: CategoryInput, audit: CategoryAudit): Promise<Category> {
    return this.save(input, audit, id);
  }

  private async save(input: CategoryInput, audit: CategoryAudit, id?: number): Promise<Category> {
    // TODO(shared): replace local Arabic error messages with the shared catalog [PENDING-G4]
    try {
      return await this.dataSource.transaction(async (manager) => {
        const repository = manager.getRepository(Category);
        const category = id === undefined ? repository.create(input) : await repository.findOneBy({ id });
        if (!category) throw new NotFoundException({ code: 'NOT_FOUND', message: 'العنصر غير موجود' });
        Object.assign(category, input);
        const saved = await repository.save(category);
        await audit(manager, saved);
        return saved;
      });
    } catch (error) {
      if (error instanceof QueryFailedError && (error.driverError as { code?: string; constraint?: string }).code === '23505' && (error.driverError as { constraint?: string }).constraint === 'UQ_categories_name') {
        throw new ConflictException({ code: 'CONFLICT', message: 'اسم التصنيف مستخدم بالفعل' });
      }
      throw error;
    }
  }
}
