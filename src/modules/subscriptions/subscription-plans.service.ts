import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, QueryFailedError, Repository } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { pageResult } from '../../common/pagination.js';
import { asCatalogId } from '../catalog/product-response.mapper.js';
import { ProductsService } from '../catalog/products.service.js';
import { SubscriptionPlan } from './entities/subscription-plan.entity.js';

export type PlanInput = {
  grandma_id: number;
  season_id?: number | null;
  box_id: number;
  plan_type: SubscriptionPlan['plan_type'];
  name: string;
  image_url?: string | null;
  price: number;
  duration_days: number;
  deliveries_count: number;
  availability_status: SubscriptionPlan['availability_status'];
};

export type PlanFilters = {
  plan_type?: SubscriptionPlan['plan_type'];
  grandma_id?: number;
  availability_status?: SubscriptionPlan['availability_status'];
};

type Audit = (manager: EntityManager, plan: SubscriptionPlan, action: string) => Promise<void>;

@Injectable()
export class SubscriptionPlansService {
  constructor(
    @InjectRepository(SubscriptionPlan) private readonly plans: Repository<SubscriptionPlan>,
    private readonly dataSource: DataSource,
    private readonly products: ProductsService,
  ) {}

  findActiveForCheckout(manager: EntityManager, id: number): Promise<SubscriptionPlan | null> {
    return manager.getRepository(SubscriptionPlan).findOne({
      where: { id, availability_status: 'active' },
      lock: { mode: 'pessimistic_read' },
    });
  }

  async list(page: number, limit: number, filters: PlanFilters, publicOnly: boolean) {
    const query = this.plans.createQueryBuilder('plan').leftJoinAndSelect('plan.grandma', 'grandma');
    if (filters.plan_type) query.andWhere('plan.plan_type = :type', { type: filters.plan_type });
    if (filters.grandma_id) query.andWhere('plan.grandma_id = :grandma', { grandma: filters.grandma_id });
    const availability = publicOnly ? 'active' : filters.availability_status;
    if (availability) query.andWhere('plan.availability_status = :availability', { availability });
    const offset = (page - 1) * limit;
    if (!Number.isSafeInteger(offset)) {
      const total = await query.getCount();
      return pageResult([], page, limit, total);
    }
    const [plans, total] = await query.orderBy('plan.id', 'ASC').skip(offset).take(limit).getManyAndCount();
    return pageResult(await Promise.all(plans.map((plan) => this.view(plan, publicOnly))), page, limit, total);
  }

  async get(id: number, publicOnly: boolean) {
    const plan = await this.plans.findOne({
      where: publicOnly ? { id, availability_status: 'active' } : { id },
      relations: { grandma: true },
    });
    if (!plan) throw this.notFound();
    return this.view(plan, publicOnly);
  }

  async getForSubscription(id: number) {
    const plan = await this.plans.findOne({ where: { id }, relations: { grandma: true } });
    if (!plan) throw this.notFound();
    return this.view(plan, true);
  }

  async save(input: PlanInput, audit: Audit, id?: number) {
    try {
      const plan = await this.dataSource.transaction(async (manager) => {
        const repo = manager.getRepository(SubscriptionPlan);
        const entity = id === undefined ? repo.create() : await repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
        if (!entity) throw this.notFound();
        if (!await this.products.boxBelongsToGrandma(manager, input.box_id, input.grandma_id)) {
          throw new UnprocessableEntityException({ code: 'VALIDATION_ERROR', message: 'الصندوق لا ينتمي إلى الجدة المحددة' });
        }
        Object.assign(entity, input, { season_id: input.season_id ?? null, image_url: input.image_url ?? null, price: input.price.toFixed(2) });
        const saved = await repo.save(entity);
        await audit(manager, saved, id === undefined ? 'subscription_plan.create' : 'subscription_plan.update');
        return saved;
      });
      return this.get(plan.id, false);
    } catch (error) {
      const driver = error instanceof QueryFailedError ? error.driverError as { code?: string; constraint?: string } : undefined;
      if (driver?.code === '23503' && ['FK_subscription_plans_grandma', 'FK_subscription_plans_season', 'FK_subscription_plans_box'].includes(driver.constraint ?? '')) {
        throw new UnprocessableEntityException({ code: 'VALIDATION_ERROR', message: 'بيانات الخطة غير صالحة' });
      }
      throw error;
    }
  }

  async remove(id: number, audit: Audit): Promise<void> {
    try {
      await this.dataSource.transaction(async (manager) => {
        const repo = manager.getRepository(SubscriptionPlan);
        const plan = await repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
        if (!plan) throw this.notFound();
        await audit(manager, plan, 'subscription_plan.delete');
        await repo.remove(plan);
      });
    } catch (error) {
      const driver = error instanceof QueryFailedError ? error.driverError as { code?: string; constraint?: string } : undefined;
      if ((driver?.code === '23503' || driver?.code === '23001') && driver.constraint === 'FK_subscriptions_plan') {
        throw new ConflictException({ code: 'CONFLICT', message: 'لا يمكن حذف الخطة لوجود اشتراكات مرتبطة بها' });
      }
      throw error;
    }
  }

  private async view(plan: SubscriptionPlan, publicOnly: boolean) {
    const box = await this.products.view(plan.box_id);
    const { allows_shipping: _allowsShipping, ...category } = box.category;
    return {
      id: asCatalogId(plan.id)!,
      grandma: { id: asCatalogId(plan.grandma.id)!, name: plan.grandma.name },
      season_id: asCatalogId(plan.season_id),
      box: publicOnly ? { ...box, category } : box,
      plan_type: plan.plan_type, name: plan.name, image_url: plan.image_url,
      price: Number(plan.price), duration_days: plan.duration_days, deliveries_count: plan.deliveries_count,
      availability_status: plan.availability_status, created_at: plan.created_at, updated_at: plan.updated_at,
    };
  }

  private notFound() {
    return new NotFoundException({ code: 'NOT_FOUND', message: 'العنصر غير موجود' });
  }
}
