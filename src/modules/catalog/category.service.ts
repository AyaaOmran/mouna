import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, QueryFailedError, Repository } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { Category } from './entities/category.entity.js';

type CategoryInput = Pick<Category, 'name' | 'status' | 'allows_shipping'>;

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

  findForProduct(manager: EntityManager, id: number): Promise<Category | null> {
    return manager.getRepository(Category).findOneBy({ id });
  }

  async create(input: CategoryInput, audit: CategoryAudit): Promise<Category> {
    return this.save(input, audit);
  }

  async update(id: number, input: CategoryInput, audit: CategoryAudit): Promise<Category> {
    return this.save(input, audit, id);
  }

  private async save(input: CategoryInput, audit: CategoryAudit, id?: number): Promise<Category> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const repository = manager.getRepository(Category);
        const category = id === undefined ? repository.create(input) : await repository.findOne({
          where: { id }, lock: { mode: 'pessimistic_write' },
        });
        if (!category) throw new NotFoundException({ code: 'NOT_FOUND', message: 'العنصر غير موجود' });
        if (input.name === 'طبخات' && category.system_key !== 'cooked_food') {
          if (await repository.existsBy({ system_key: 'cooked_food' })) {
            throw new ConflictException({ code: 'CONFLICT', message: 'تصنيف الطبخات موجود بالفعل' });
          }
          category.system_key = 'cooked_food';
        }
        if (category.system_key === 'cooked_food' && input.allows_shipping) {
          throw new UnprocessableEntityException({ code: 'VALIDATION_ERROR', message: 'لا يمكن تفعيل الشحن لتصنيف الطبخات' });
        }
        Object.assign(category, input);
        const saved = await repository.save(category);
        await audit(manager, saved);
        return saved;
      });
    } catch (error) {
      if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === '23505' &&
          ['UQ_categories_name', 'UQ_categories_system_key'].includes((error.driverError as { constraint?: string }).constraint ?? '')) {
        throw new ConflictException({ code: 'CONFLICT', message: 'اسم التصنيف مستخدم بالفعل' });
      }
      throw error;
    }
  }
}
