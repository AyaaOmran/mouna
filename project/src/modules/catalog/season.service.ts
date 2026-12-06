import { pageResult } from '../../common/pagination.js';
import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { asCatalogId } from './product-response.mapper.js';
import { Season } from './entities/season.entity.js';

type SeasonInput = Pick<Season, 'name' | 'start_date' | 'end_date'>;
type SeasonStatus = 'upcoming' | 'active' | 'ended';

export type SeasonAudit = (manager: EntityManager, season: Season) => Promise<void>;

@Injectable()
export class SeasonService {
  constructor(
    @InjectRepository(Season) private readonly seasons: Repository<Season>,
    private readonly dataSource: DataSource,
  ) {}

  status(season: Season, today: string): SeasonStatus {
    if (today < season.start_date) return 'upcoming';
    if (today > season.end_date) return 'ended';
    return 'active';
  }

  listAdmin(): Promise<Season[]> {
    return this.seasons.find({ order: { id: 'ASC' } });
  }

  async list(page: number, limit: number, today: string, status?: SeasonStatus) {
    const query = this.seasons.createQueryBuilder('season');
    if (status === 'upcoming') query.where('season.start_date > :today', { today });
    if (status === 'active') query.where('season.start_date <= :today AND season.end_date >= :today', { today });
    if (status === 'ended') query.where('season.end_date < :today', { today });
    const [seasons, total] = await query.orderBy('season.id', 'ASC').skip((page - 1) * limit).take(limit).getManyAndCount();
    return pageResult(seasons.map((season) => ({
        id: asCatalogId(season.id)!,
        name: season.name,
        start_date: season.start_date,
        end_date: season.end_date,
        created_at: season.created_at,
        updated_at: season.updated_at,
        status: this.status(season, today),
      })), page, limit, total);
  }

  async create(input: SeasonInput, audit: SeasonAudit): Promise<Season> {
    return this.save(input, audit);
  }

  async update(id: number, input: SeasonInput, audit: SeasonAudit): Promise<Season> {
    return this.save(input, audit, id);
  }

  private async save(input: SeasonInput, audit: SeasonAudit, id?: number): Promise<Season> {
    if (input.end_date < input.start_date) {
      throw new UnprocessableEntityException({ code: 'VALIDATION_ERROR', message: 'تاريخ النهاية يجب ألا يسبق تاريخ البداية' });
    }
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(Season);
      const season = id === undefined ? repository.create(input) : await repository.findOneBy({ id });
      if (!season) throw new NotFoundException({ code: 'NOT_FOUND', message: 'العنصر غير موجود' });
      Object.assign(season, input);
      const saved = await repository.save(season);
      await audit(manager, saved);
      return saved;
    });
  }
}
