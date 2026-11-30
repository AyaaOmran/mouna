import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { Season } from './entities/season.entity.js';

type SeasonInput = Pick<Season, 'name' | 'start_date' | 'end_date'>;
type SeasonStatus = 'upcoming' | 'active' | 'ended';

// TODO(dev1): transactional ActivityLog writer accepting EntityManager, actor and entity details [PENDING-G2]
export type SeasonAudit = (manager: EntityManager, season: Season) => Promise<void>;

@Injectable()
export class SeasonService {
  constructor(
    @InjectRepository(Season) private readonly seasons: Repository<Season>,
    private readonly dataSource: DataSource,
  ) {}

  // TODO(shared): integrate the shared configured store-date provider [PENDING-U3]
  status(season: Season, today: string): SeasonStatus {
    if (today < season.start_date) return 'upcoming';
    if (today > season.end_date) return 'ended';
    return 'active';
  }

  listAdmin(): Promise<Season[]> {
    return this.seasons.find({ order: { id: 'ASC' } });
  }

  // TODO(shared): shared pagination helper and metadata mapper [PENDING-G3]
  async list(page: number, limit: number, today: string, status?: SeasonStatus) {
    const query = this.seasons.createQueryBuilder('season');
    if (status === 'upcoming') query.where('season.start_date > :today', { today });
    if (status === 'active') query.where('season.start_date <= :today AND season.end_date >= :today', { today });
    if (status === 'ended') query.where('season.end_date < :today', { today });
    const [seasons, total] = await query.orderBy('season.id', 'ASC').skip((page - 1) * limit).take(limit).getManyAndCount();
    return {
      data: seasons.map((season) => ({
        id: season.id,
        name: season.name,
        start_date: season.start_date,
        end_date: season.end_date,
        created_at: season.created_at,
        updated_at: season.updated_at,
        status: this.status(season, today),
      })),
      meta: { page, limit, total, total_pages: Math.ceil(total / limit) },
    };
  }

  async create(input: SeasonInput, audit: SeasonAudit): Promise<Season> {
    return this.save(input, audit);
  }

  async update(id: number, input: SeasonInput, audit: SeasonAudit): Promise<Season> {
    return this.save(input, audit, id);
  }

  private async save(input: SeasonInput, audit: SeasonAudit, id?: number): Promise<Season> {
    // TODO(shared): replace local Arabic error messages with the shared catalog [PENDING-G4]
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
