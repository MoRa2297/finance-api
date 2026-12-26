import { Test, TestingModule } from '@nestjs/testing';
import { TransactionType, User } from '@prisma/client';
import { AppModule } from '../src/app.module';
import { AuthService } from '../src/auth/auth.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { TransactionCoreService } from '../src/transaction-core/transaction-core.service';

describe('Database (e2e)', () => {
  let module: TestingModule;
  let prisma: PrismaService;
  let user: User;

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    await module.init();
    prisma = module.get(PrismaService);
  });

  beforeEach(async () => {
    user = await prisma.user.create({
      data: { email: 'ada@finance.test', password: 'not-a-real-hash' },
    });
  });

  afterEach(async () => {
    await prisma.transferDetail.deleteMany({
      where: { fromAccount: { userId: user.id } },
    });
    await prisma.user.deleteMany({ where: { id: user.id } });
  });

  afterAll(async () => {
    await module.close();
  });

  it('deletes a user who made a transfer', async () => {
    const [fromAccount, toAccount] = await Promise.all(
      ['Main', 'Savings'].map((name) =>
        prisma.bankAccount.create({
          data: { name, startingBalance: 100, userId: user.id },
        }),
      ),
    );
    await module.get(TransactionCoreService).createTransfer({
      amount: 10,
      date: new Date('2026-01-01'),
      description: 'Savings',
      note: '',
      userId: user.id,
      fromAccountId: fromAccount.id,
      toAccountId: toAccount.id,
    });

    await module.get(AuthService).deleteAccount(user.id);

    const accountCount = await prisma.bankAccount.count({
      where: { userId: user.id },
    });
    const deletedUser = await prisma.user.findUnique({
      where: { id: user.id },
    });
    expect(accountCount).toBe(0);
    expect(deletedUser).toBeNull();
  });

  it('keeps one order for the transactions of one day across the pages', async () => {
    await prisma.transaction.createMany({
      data: Array.from({ length: 5 }, (_, index) => ({
        amount: index + 1,
        date: new Date('2026-01-01'),
        description: `Coffee ${index}`,
        note: '',
        recurrent: false,
        type: TransactionType.EXPENSE,
        userId: user.id,
      })),
    });
    const transactionCore = module.get(TransactionCoreService);

    const pages = await Promise.all(
      [1, 2, 3].map((page) =>
        transactionCore.findMany({ userId: user.id, page, limit: 2 }),
      ),
    );

    const ids = pages.flatMap(({ data }) => data.map(({ id }) => id));
    expect(ids).toEqual([...ids].sort((a, b) => b - a));
    expect(ids).toHaveLength(5);
  });
});
