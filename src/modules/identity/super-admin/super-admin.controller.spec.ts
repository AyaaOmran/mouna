import { Test, TestingModule } from '@nestjs/testing';
import { SuperAdminController } from './super-admin.controller.js';
import { describe, it, expect, beforeEach } from 'vitest';
describe('SuperAdminController', () => {
  let controller: SuperAdminController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [SuperAdminController],
    }).compile();

    controller = module.get<SuperAdminController>(SuperAdminController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
