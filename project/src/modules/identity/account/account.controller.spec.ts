import { Test, TestingModule } from '@nestjs/testing';
import { AccountController } from './account.controller.js';
import { AccountService } from './account.service.js';
import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('AccountController', () => {
  let controller: AccountController;
  const account = {
    getProfile: vi.fn(),
    updateProfile: vi.fn(),
    requestPhoneChange: vi.fn(),
    verifyPhoneChange: vi.fn(),
    changePassword: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AccountController],
      providers: [{ provide: AccountService, useValue: account }],
    }).compile();
    controller = module.get<AccountController>(AccountController);
  });

  it('uses request.user.id for all account operations', async () => {
    const req = { user: { id: 7 } } as never;
    await controller.getProfile(req);
    await controller.updateProfile(req, { first_name: 'سارة', last_name: 'علي' });
    await controller.requestPhoneChange(req, { phone: '+963911111111' });
    await controller.verifyPhoneChange(req, { phone: '+963911111111', code: '123456' });
    await controller.changePassword(req, { current_password: 'old', password: 'newpassword', confirm_password: 'newpassword' });

    expect(account.getProfile).toHaveBeenCalledWith(7);
    expect(account.updateProfile).toHaveBeenCalledWith(7, expect.any(Object));
    expect(account.requestPhoneChange).toHaveBeenCalledWith(7, expect.any(Object));
    expect(account.verifyPhoneChange).toHaveBeenCalledWith(7, expect.any(Object));
    expect(account.changePassword).toHaveBeenCalledWith(7, expect.any(Object));
  });
});
