import { pageResult } from '../../common/pagination.js';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource, In, Repository } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { Grandma } from './entities/grandma.entity.js';
import { Recipe } from './entities/recipe.entity.js';
import { VoiceMessage } from './entities/voice-message.entity.js';
import type { RequireFieldPermission } from '../identity/admin-field-permission.js';

type GrandmaInput = Pick<Grandma, 'name' | 'status'> & Partial<Pick<Grandma, 'image_url' | 'story' | 'bio' | 'admin_phone' | 'order_hours_from' | 'order_hours_to'>>;
type RecipeInput = Pick<Recipe, 'title'> & Partial<Pick<Recipe, 'content'>>;
type VoiceInput = Pick<VoiceMessage, 'audio_url' | 'status'> & Partial<Pick<VoiceMessage, 'title'>>;
type GrandmaListFilters = {
  publicOnly?: boolean;
  status?: Grandma['status'];
  q?: string;
  is_grandma_of_month?: boolean;
};

export type GrandmaAudit = (manager: EntityManager, entity: Grandma | Recipe | VoiceMessage) => Promise<void>;

@Injectable()
export class GrandmasService {
  constructor(
    @InjectRepository(Grandma) private readonly grandmas: Repository<Grandma>,
    @InjectRepository(Recipe) private readonly recipes: Repository<Recipe>,
    @InjectRepository(VoiceMessage) private readonly voices: Repository<VoiceMessage>,
    private readonly dataSource: DataSource,
  ) {}

  async list(page: number, limit: number, filters: GrandmaListFilters = {}) {
    const query = this.grandmas.createQueryBuilder('grandma');
    if (filters.publicOnly) query.andWhere('grandma.status IN (:...statuses)', { statuses: ['active', 'unavailable'] });
    if (filters.status) query.andWhere('grandma.status = :status', { status: filters.status });
    if (filters.q) {
      const search = filters.q.replace(/[\\%_]/g, '\\$&');
      query.andWhere("grandma.name ILIKE :search ESCAPE '\\'", { search: `%${search}%` });
    }
    if (filters.is_grandma_of_month !== undefined) {
      query.andWhere('grandma.is_grandma_of_month = :ofMonth', { ofMonth: filters.is_grandma_of_month });
    }
    const [data, total] = await query.orderBy('grandma.id', 'ASC').skip((page - 1) * limit).take(limit).getManyAndCount();
    return pageResult(data, page, limit, total);
  }

  async get(id: number): Promise<Grandma> {
    const grandma = await this.grandmas.findOneBy({ id });
    if (!grandma) throw this.notFound();
    return grandma;
  }

  async create(input: GrandmaInput, audit: GrandmaAudit): Promise<Grandma> {
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(Grandma);
      const saved = await repository.save(repository.create(input));
      await audit(manager, saved);
      return saved;
    });
  }

  async update(id: number, input: GrandmaInput, audit: GrandmaAudit, requireFieldPermission: RequireFieldPermission): Promise<Grandma> {
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(Grandma);
      const grandma = await repository.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!grandma) throw this.notFound();
      if (grandma.status !== input.status) await requireFieldPermission(manager, 'grandmas.change_status');
      const saved = await repository.save(Object.assign(grandma, input));
      await audit(manager, saved);
      return saved;
    });
  }

  async setOfMonth(id: number, audit: GrandmaAudit): Promise<Grandma> {
    return this.dataSource.transaction(async (manager) => {
      await manager.query('LOCK TABLE "grandmas" IN SHARE ROW EXCLUSIVE MODE');
      const repository = manager.getRepository(Grandma);
      const grandma = await repository.findOneBy({ id });
      if (!grandma) throw this.notFound();
      await repository.update({ is_grandma_of_month: true }, { is_grandma_of_month: false });
      grandma.is_grandma_of_month = true;
      const saved = await repository.save(grandma);
      await audit(manager, saved);
      return saved;
    });
  }

  async listRecipes(grandmaId: number): Promise<Recipe[]> {
    await this.get(grandmaId);
    return this.recipes.find({ where: { grandma_id: grandmaId }, order: { id: 'ASC' } });
  }

  async createRecipe(grandmaId: number, input: RecipeInput, audit: GrandmaAudit): Promise<Recipe> {
    return this.dataSource.transaction(async (manager) => {
      if (!await manager.getRepository(Grandma).existsBy({ id: grandmaId })) throw this.notFound();
      const repository = manager.getRepository(Recipe);
      const saved = await repository.save(repository.create({ ...input, grandma_id: grandmaId }));
      await audit(manager, saved);
      return saved;
    });
  }

  async updateRecipe(id: number, input: RecipeInput, audit: GrandmaAudit): Promise<Recipe> {
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(Recipe);
      const recipe = await repository.findOneBy({ id });
      if (!recipe) throw this.notFound();
      const saved = await repository.save(Object.assign(recipe, input));
      await audit(manager, saved);
      return saved;
    });
  }

  async deleteRecipe(id: number, audit: GrandmaAudit): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(Recipe);
      const recipe = await repository.findOneBy({ id });
      if (!recipe) throw this.notFound();
      await audit(manager, recipe);
      await repository.remove(recipe);
    });
  }

  async listVoices(grandmaId: number): Promise<VoiceMessage[]> {
    await this.get(grandmaId);
    return this.voices.find({ where: { grandma_id: grandmaId }, order: { id: 'ASC' } });
  }

  async createVoice(grandmaId: number, input: VoiceInput, audit: GrandmaAudit): Promise<VoiceMessage> {
    return this.dataSource.transaction(async (manager) => {
      if (!await manager.getRepository(Grandma).existsBy({ id: grandmaId })) throw this.notFound();
      const repository = manager.getRepository(VoiceMessage);
      const voice = repository.create({ ...input, grandma_id: grandmaId, uuid: randomUUID() });
      const saved = await repository.save(voice);
      await audit(manager, saved);
      return saved;
    });
  }

  async updateVoice(id: number, input: VoiceInput, audit: GrandmaAudit): Promise<VoiceMessage> {
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(VoiceMessage);
      const voice = await repository.findOneBy({ id });
      if (!voice) throw this.notFound();
      const saved = await repository.save(Object.assign(voice, input));
      await audit(manager, saved);
      return saved;
    });
  }

  async getActiveVoice(uuid: string): Promise<VoiceMessage> {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uuid)) throw this.notFound();
    const voice = await this.voices.findOne({ where: { uuid, status: 'active' }, relations: { grandma: true } });
    if (!voice) throw this.notFound();
    return voice;
  }

  async findActiveVoicesByIds(ids: number[]): Promise<VoiceMessage[]> {
    if (ids.length === 0) return [];
    return this.voices.find({
      where: { id: In(ids), status: 'active' },
      relations: { grandma: true },
    });
  }

  async getVoice(id: number): Promise<VoiceMessage> {
    const voice = await this.voices.findOneBy({ id });
    if (!voice) throw this.notFound();
    return voice;
  }

  activeVoiceBelongsToGrandma(manager: EntityManager, voiceId: number, grandmaId: number): Promise<boolean> {
    return manager.getRepository(VoiceMessage).existsBy({ id: voiceId, grandma_id: grandmaId, status: 'active' });
  }

  private notFound(): NotFoundException {
    return new NotFoundException({ code: 'NOT_FOUND', message: 'العنصر غير موجود' });
  }
}
