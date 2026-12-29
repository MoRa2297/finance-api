import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CategoryType, Prisma } from '@prisma/client';
import { PrismaService } from '@prisma-client/prisma.service';
import { TransactionCoreService } from '@transaction-core/transaction-core.service';
import { CreateBudgetDto, UpdateBudgetDto } from './dto';
import { getCurrentMonth, getMonthRange } from './budget-month';
import {
  type IBudgetUsage,
  sortByUsedShare,
  toBudgetUsage,
} from './budget-usage';
import {
  BUDGET_INCLUDE,
  type TBudgetWithCategory,
} from './budget-with-category';

const MAX_DATABASE_ID = 2_147_483_647;

// Prisma throws on an id outside the INTEGER range, instead of finding nothing.
const isPossibleId = (id: number): boolean => id > 0 && id <= MAX_DATABASE_ID;

const UNIQUE_VIOLATION = 'P2002';
const FOREIGN_KEY_VIOLATION = 'P2003';

const hasPrismaCode = (error: unknown, code: string): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;

@Injectable()
export class BudgetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transactionCore: TransactionCoreService,
  ) {}

  async getBudgets(
    userId: number,
    month: string = getCurrentMonth(),
  ): Promise<IBudgetUsage[]> {
    const budgets = await this.prisma.budget.findMany({
      where: { category: { userId } },
      orderBy: { id: 'asc' },
      include: BUDGET_INCLUDE,
    });
    const budgetUsages = await this.computeUsages(userId, budgets, month);

    return sortByUsedShare(budgetUsages);
  }

  async createBudget(
    userId: number,
    dto: CreateBudgetDto,
  ): Promise<IBudgetUsage> {
    await this.verifyExpenseCategory(dto.categoryId, userId);
    const budget = await this.insertBudget(dto);

    return this.computeCurrentUsage(userId, budget);
  }

  async updateBudget(
    id: number,
    userId: number,
    dto: UpdateBudgetDto,
  ): Promise<IBudgetUsage> {
    this.verifyPossibleBudgetId(id);

    const [budget] = await this.prisma.budget.updateManyAndReturn({
      where: { id, category: { userId } },
      data: { amount: dto.amount, updateDate: new Date() },
      include: BUDGET_INCLUDE,
    });
    if (!budget) throw this.budgetNotFound(id);

    return this.computeCurrentUsage(userId, budget);
  }

  async deleteBudget(id: number, userId: number): Promise<{ message: string }> {
    this.verifyPossibleBudgetId(id);

    const { count } = await this.prisma.budget.deleteMany({
      where: { id, category: { userId } },
    });
    if (count === 0) throw this.budgetNotFound(id);

    return { message: 'Budget deleted successfully' };
  }

  private async insertBudget({
    categoryId,
    amount,
  }: CreateBudgetDto): Promise<TBudgetWithCategory> {
    try {
      return await this.prisma.budget.create({
        data: { categoryId, amount },
        include: BUDGET_INCLUDE,
      });
    } catch (error) {
      if (hasPrismaCode(error, UNIQUE_VIOLATION)) {
        throw new ConflictException('This category already has a budget');
      }
      // The category was deleted after the check.
      if (hasPrismaCode(error, FOREIGN_KEY_VIOLATION)) {
        throw this.categoryNotFound(categoryId);
      }
      throw error;
    }
  }

  private async computeCurrentUsage(
    userId: number,
    budget: TBudgetWithCategory,
  ): Promise<IBudgetUsage> {
    const [budgetUsage] = await this.computeUsages(
      userId,
      [budget],
      getCurrentMonth(),
    );
    return budgetUsage;
  }

  private async computeUsages(
    userId: number,
    budgets: TBudgetWithCategory[],
    month: string,
  ): Promise<IBudgetUsage[]> {
    const expenseTotals = await this.transactionCore.sumExpensesByCategory({
      userId,
      categoryIds: budgets.map(({ category }) => category.id),
      ...getMonthRange(month),
    });

    return budgets.map((budget) =>
      toBudgetUsage(budget, expenseTotals.get(budget.category.id) ?? 0),
    );
  }

  private async verifyExpenseCategory(
    categoryId: number,
    userId: number,
  ): Promise<void> {
    if (!isPossibleId(categoryId)) throw this.categoryNotFound(categoryId);

    const category = await this.prisma.category.findFirst({
      where: { id: categoryId, userId },
    });
    if (!category) throw this.categoryNotFound(categoryId);

    if (category.type !== CategoryType.EXPENSE) {
      throw new BadRequestException(
        'Only an expense category can have a budget',
      );
    }
  }

  private verifyPossibleBudgetId(id: number): void {
    if (!isPossibleId(id)) throw this.budgetNotFound(id);
  }

  private categoryNotFound(id: number): NotFoundException {
    return new NotFoundException(`Category with id ${id} not found`);
  }

  private budgetNotFound(id: number): NotFoundException {
    return new NotFoundException(`Budget with id ${id} not found`);
  }
}
