import * as argon2 from 'argon2';
import { DataSource } from 'typeorm';
import { createDataSourceOptions } from '../database.config.js';
import { User, UserRole, UserStatus } from '../../modules/identity/entities/user.entity.js';

const ACCOUNTS = [
  {
    phone: '+963900000001',
    password: 'SuperAdmin123!',
    first_name: 'مونة',
    last_name: 'الجدّات',
    role: UserRole.SUPER_ADMIN,
  },
  {
    phone: '+963900000002',
    password: 'Admin123!',
    first_name: 'فرح',
    last_name: 'المشرف',
    role: UserRole.ADMIN,
  },
] as const;

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Development account seed refuses to run in production');
  }

  const dataSource = new DataSource({
    ...createDataSourceOptions(),
    entities: [User],
  });

  await dataSource.initialize();
  try {
    await dataSource.transaction(async (manager) => {
      const users = manager.getRepository(User);

      for (const account of ACCOUNTS) {
        const password_hash = await argon2.hash(account.password, {
          type: argon2.argon2id,
          memoryCost: 65536,
          timeCost: 3,
          parallelism: 4,
        });

        await users.upsert(
          {
            phone: account.phone,
            first_name: account.first_name,
            last_name: account.last_name,
            password_hash,
            role: account.role,
            status: UserStatus.ACTIVE,
          },
          ['phone'],
        );
      }
    });
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
