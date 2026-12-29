import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { CategoryType, TransactionType } from '@prisma/client';
import type { Server } from 'http';
import * as request from 'supertest';
import { PrismaService } from '@prisma-client/prisma.service';
import { createE2eApp } from './e2e-app';

interface IMovementOptions {
  type?: TransactionType;
  date?: string;
  ownerId?: number;
}

const NOW = new Date(2026, 2, 15, 12);
const UNKNOWN_ID = 2_147_483_647;
const ID_OUTSIDE_THE_DATABASE_RANGE = 3_000_000_000;

describe('Budgets (e2e)', () => {
  let app: INestApplication;
  let server: Server;
  let prisma: PrismaService;
  let colorId: number;
  let iconId: number;
  let userId: number;
  let otherUserId: number;

  const createUser = async (): Promise<number> => {
    const user = await prisma.user.create({
      data: { email: 'budget-e2e@test.com' },
    });
    return user.id;
  };

  const createCategory = async (
    ownerId = userId,
    type: CategoryType = CategoryType.EXPENSE,
  ): Promise<number> => {
    const category = await prisma.category.create({
      data: { name: 'Groceries', type, userId: ownerId, colorId, iconId },
    });
    return category.id;
  };

  const createBudget = async (
    categoryId: number,
    amount = 100,
  ): Promise<number> => {
    const budget = await prisma.budget.create({ data: { categoryId, amount } });
    return budget.id;
  };

  const addMovement = (
    categoryId: number,
    amount: number,
    {
      type = TransactionType.EXPENSE,
      date = '2026-03-10',
      ownerId = userId,
    }: IMovementOptions = {},
  ) =>
    prisma.transaction.create({
      data: {
        amount,
        type,
        date: new Date(date),
        description: 'Movement',
        userId: ownerId,
        categoryId,
      },
    });

  const send = (
    method: 'get' | 'post' | 'put' | 'delete',
    path: string,
    body?: object,
  ) => {
    const token = app.get(JwtService).sign({ sub: userId });
    return request(server)
      [method](path)
      .set('Authorization', `Bearer ${token}`)
      .send(body);
  };

  beforeAll(async () => {
    app = await createE2eApp();
    server = app.getHttpServer() as Server;
    prisma = app.get(PrismaService);

    // After the start of the app: GraphQL recognises the Date type by identity.
    jest.useFakeTimers({
      now: NOW,
      doNotFake: [
        'nextTick',
        'queueMicrotask',
        'setImmediate',
        'clearImmediate',
        'setInterval',
        'clearInterval',
        'setTimeout',
        'clearTimeout',
      ],
    });

    const color = await prisma.color.create({ data: { hexCode: '#EF4444' } });
    const icon = await prisma.categoryIcon.create({
      data: { iconName: 'cart-outline' },
    });
    colorId = color.id;
    iconId = icon.id;
  });

  beforeEach(async () => {
    userId = await createUser();
    otherUserId = await createUser();
  });

  afterEach(async () => {
    await prisma.user.deleteMany({
      where: { id: { in: [userId, otherUserId] } },
    });
  });

  afterAll(async () => {
    await prisma.color.delete({ where: { id: colorId } });
    await prisma.categoryIcon.delete({ where: { id: iconId } });
    await app.close();
    jest.useRealTimers();
  });

  it.each([
    ['get', '/budgets'],
    ['post', '/budgets'],
    ['put', '/budgets/1'],
    ['delete', '/budgets/1'],
  ] as const)('refuses %s %s without a session', async (method, path) => {
    await request(server)[method](path).expect(401);
  });

  describe('GET /budgets', () => {
    it('gives the budget with the category in the form of GET /categories', async () => {
      const categoryId = await createCategory();
      const id = await createBudget(categoryId, 200);
      await addMovement(categoryId, 50.25);

      const categories = await send('get', '/categories').expect(200);
      const budgets = await send('get', '/budgets').expect(200);

      expect(budgets.body.data).toEqual([
        {
          id,
          amount: 200,
          spent: 50.25,
          remaining: 149.75,
          category: categories.body.data[0],
        },
      ]);
    });

    it('sums the cents without a float error', async () => {
      const categoryId = await createCategory();
      await createBudget(categoryId, 1);
      await addMovement(categoryId, 0.1);
      await addMovement(categoryId, 0.2);
      await addMovement(categoryId, 0.3);

      const { body } = await send('get', '/budgets').expect(200);

      expect(body.data[0]).toMatchObject({ spent: 0.6, remaining: 0.4 });
    });

    it('gives a negative remaining when the limit is passed', async () => {
      const categoryId = await createCategory();
      await createBudget(categoryId, 10.1);
      await addMovement(categoryId, 10.4);

      const { body } = await send('get', '/budgets').expect(200);

      expect(body.data[0].remaining).toBe(-0.3);
    });

    it('counts neither the income nor the transfers of the category', async () => {
      const categoryId = await createCategory();
      await createBudget(categoryId);
      await addMovement(categoryId, 5);
      await addMovement(categoryId, 7, { type: TransactionType.INCOME });
      await addMovement(categoryId, 9, { type: TransactionType.TRANSFER });

      const { body } = await send('get', '/budgets').expect(200);

      expect(body.data[0].spent).toBe(5);
    });

    it('counts the first and the last day of the asked month, and no other month', async () => {
      const categoryId = await createCategory();
      await createBudget(categoryId);
      await addMovement(categoryId, 1, { date: '2026-01-31' });
      await addMovement(categoryId, 2, { date: '2026-02-01' });
      await addMovement(categoryId, 4, { date: '2026-02-28' });
      await addMovement(categoryId, 8, { date: '2026-03-01' });

      const { body } = await send('get', '/budgets?month=2026-02').expect(200);

      expect(body.data[0].spent).toBe(6);
    });

    it('uses the current month when no month is asked', async () => {
      const categoryId = await createCategory();
      await createBudget(categoryId);
      await addMovement(categoryId, 1, { date: '2026-02-28' });
      await addMovement(categoryId, 2, { date: '2026-03-31' });

      const { body } = await send('get', '/budgets').expect(200);

      expect(body.data[0].spent).toBe(2);
    });

    it('puts the highest share of the limit first, not the highest expense', async () => {
      const halfUsedCategoryId = await createCategory();
      const unusedCategoryId = await createCategory();
      const almostUsedCategoryId = await createCategory();
      const halfUsedId = await createBudget(halfUsedCategoryId, 1000);
      const unusedId = await createBudget(unusedCategoryId, 50);
      const almostUsedId = await createBudget(almostUsedCategoryId, 10);
      await addMovement(halfUsedCategoryId, 500);
      await addMovement(almostUsedCategoryId, 9);

      const { body } = await send('get', '/budgets').expect(200);

      const ids = (body.data as { id: number }[]).map(({ id }) => id);
      expect(ids).toEqual([almostUsedId, halfUsedId, unusedId]);
    });

    it('keeps the order of creation for equal shares, also after a change', async () => {
      const firstId = await createBudget(await createCategory());
      const secondId = await createBudget(await createCategory());
      await send('put', `/budgets/${firstId}`, { amount: 5 }).expect(200);

      const { body } = await send('get', '/budgets').expect(200);

      const ids = (body.data as { id: number }[]).map(({ id }) => id);
      expect(ids).toEqual([firstId, secondId]);
    });

    it('counts only the expenses of the user', async () => {
      const categoryId = await createCategory();
      await createBudget(categoryId);
      await addMovement(categoryId, 30);
      await addMovement(categoryId, 50, { ownerId: otherUserId });

      const { body } = await send('get', '/budgets').expect(200);

      expect(body.data[0].spent).toBe(30);
    });

    it('does not show the budgets of another user', async () => {
      await createBudget(await createCategory(otherUserId));

      const { body } = await send('get', '/budgets').expect(200);

      expect(body.data).toEqual([]);
    });

    it.each([
      '2026-13',
      '2026-00',
      '2026-3',
      '0000-01',
      '2026-03-01',
      'march',
      '',
      '2026-03&month=2026-04',
    ])('refuses the month "%s"', async (month) => {
      await send('get', `/budgets?month=${month}`).expect(400);
    });
  });

  describe('POST /budgets', () => {
    it('creates the budget with the expenses of the current month', async () => {
      const categoryId = await createCategory();
      await addMovement(categoryId, 30);
      await addMovement(categoryId, 99, { date: '2026-02-10' });

      const { body } = await send('post', '/budgets', {
        categoryId,
        amount: 120.55,
      }).expect(201);

      expect(body.data).toMatchObject({
        amount: 120.55,
        spent: 30,
        remaining: 90.55,
        category: { id: categoryId },
      });
      expect(await prisma.budget.count({ where: { categoryId } })).toBe(1);
    });

    it.each([0, -5, 10.123, 0.001, 1e-7, '10', null, undefined])(
      'refuses the amount %p',
      async (amount) => {
        const categoryId = await createCategory();

        await send('post', '/budgets', { categoryId, amount }).expect(400);
      },
    );

    it('refuses an amount too large to be a number', async () => {
      const categoryId = await createCategory();

      await send('post', '/budgets')
        .type('json')
        .send(`{"categoryId":${categoryId},"amount":1e999}`)
        .expect(400);
    });

    it.each(['1', 1.5, null, undefined])(
      'refuses the category id %p',
      async (categoryId) => {
        await send('post', '/budgets', { categoryId, amount: 10 }).expect(400);
      },
    );

    it('refuses an income category', async () => {
      const categoryId = await createCategory(userId, CategoryType.INCOME);

      await send('post', '/budgets', { categoryId, amount: 10 }).expect(400);
    });

    it.each([UNKNOWN_ID, ID_OUTSIDE_THE_DATABASE_RANGE])(
      'does not find the unknown category %d',
      async (categoryId) => {
        await send('post', '/budgets', { categoryId, amount: 10 }).expect(404);
      },
    );

    it('does not find the category of another user', async () => {
      const categoryId = await createCategory(otherUserId);

      await send('post', '/budgets', { categoryId, amount: 10 }).expect(404);
    });

    it('does not find a category deleted while the budget is created', async () => {
      const categoryId = await createCategory();
      const category = await prisma.category.delete({
        where: { id: categoryId },
      });
      jest.spyOn(prisma.category, 'findFirst').mockResolvedValueOnce(category);

      await send('post', '/budgets', { categoryId, amount: 10 }).expect(404);
    });

    it('creates one budget only when two requests arrive together', async () => {
      const categoryId = await createCategory();
      const body = { categoryId, amount: 10 };

      const responses = await Promise.all([
        send('post', '/budgets', body),
        send('post', '/budgets', body),
      ]);

      const statuses = responses.map(({ status }) => status).sort();
      expect(statuses).toEqual([201, 409]);
    });
  });

  describe('PUT /budgets/:id', () => {
    it('changes the amount and gives the expenses of the current month', async () => {
      const categoryId = await createCategory();
      const id = await createBudget(categoryId, 100);
      await addMovement(categoryId, 30);

      const { body } = await send('put', `/budgets/${id}`, {
        amount: 20,
      }).expect(200);

      expect(body.data).toMatchObject({
        id,
        amount: 20,
        spent: 30,
        remaining: -10,
        category: { id: categoryId, categoryColor: { id: colorId } },
      });
      const saved = await prisma.budget.findUnique({ where: { id } });
      expect(saved?.amount).toBe(20);
    });

    it('refuses an amount with three decimals', async () => {
      const id = await createBudget(await createCategory());

      await send('put', `/budgets/${id}`, { amount: 1.005 }).expect(400);
    });

    it.each([UNKNOWN_ID, ID_OUTSIDE_THE_DATABASE_RANGE])(
      'does not find the unknown budget %d',
      async (id) => {
        await send('put', `/budgets/${id}`, { amount: 10 }).expect(404);
      },
    );

    it('does not find, and does not change, the budget of another user', async () => {
      const id = await createBudget(await createCategory(otherUserId), 100);

      await send('put', `/budgets/${id}`, { amount: 1 }).expect(404);

      const saved = await prisma.budget.findUnique({ where: { id } });
      expect(saved?.amount).toBe(100);
    });
  });

  describe('DELETE /budgets/:id', () => {
    it('deletes the budget and keeps the category', async () => {
      const categoryId = await createCategory();
      const id = await createBudget(categoryId);

      const { body } = await send('delete', `/budgets/${id}`).expect(200);

      expect(body.data).toEqual({ message: expect.any(String) });
      expect(await prisma.budget.count({ where: { id } })).toBe(0);
      expect(await prisma.category.count({ where: { id: categoryId } })).toBe(
        1,
      );
    });

    it.each([UNKNOWN_ID, ID_OUTSIDE_THE_DATABASE_RANGE])(
      'does not find the unknown budget %d',
      async (id) => {
        await send('delete', `/budgets/${id}`).expect(404);
      },
    );

    it('does not find, and does not delete, the budget of another user', async () => {
      const id = await createBudget(await createCategory(otherUserId));

      await send('delete', `/budgets/${id}`).expect(404);

      expect(await prisma.budget.count({ where: { id } })).toBe(1);
    });
  });

  describe('the category and the user of a budget', () => {
    it('deletes the budget with its category', async () => {
      const categoryId = await createCategory();
      const id = await createBudget(categoryId);
      await addMovement(categoryId, 5);

      await send('delete', `/categories/${categoryId}`).expect(200);

      expect(await prisma.budget.count({ where: { id } })).toBe(0);
    });

    it('deletes the budget with its user', async () => {
      const id = await createBudget(await createCategory());

      await send('delete', '/auth/profile').expect(200);

      expect(await prisma.budget.count({ where: { id } })).toBe(0);
    });

    it('does not let a category with a budget become an income category', async () => {
      const categoryId = await createCategory();
      await createBudget(categoryId);

      await send('put', `/categories/${categoryId}`, {
        type: CategoryType.INCOME,
      }).expect(409);
    });

    it('lets a category with a budget change its name', async () => {
      const categoryId = await createCategory();
      await createBudget(categoryId);

      const { body } = await send('put', `/categories/${categoryId}`, {
        name: 'Food',
      }).expect(200);

      expect(body.data.name).toBe('Food');
    });

    it('lets a category without a budget become an income category', async () => {
      const categoryId = await createCategory();

      const { body } = await send('put', `/categories/${categoryId}`, {
        type: CategoryType.INCOME,
      }).expect(200);

      expect(body.data.type).toBe(CategoryType.INCOME);
    });
  });
});
