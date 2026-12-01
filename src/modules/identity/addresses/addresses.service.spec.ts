import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AddressesService } from './addresses.service.js';
import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('AddressesService', () => {
  let service: AddressesService;

  beforeEach(async () => {
    const dataSource = { getRepository: vi.fn(), transaction: vi.fn() };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AddressesService,
        { provide: DataSource, useValue: dataSource },
      ],
    }).compile();

    service = module.get<AddressesService>(AddressesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
