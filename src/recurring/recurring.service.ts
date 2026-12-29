import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import {
  Prisma,
  RecurringRule,
  RecurringType,
  TransactionType,
} from '@prisma/client';
import { PrismaService } from '@prisma-client/prisma.service';
import { ICreateRecurringRule, IUpdateRecurringRule } from './interfaces';
import { FilterRecurringRuleDto } from './dto';
import {
  RECURRING_RULE_INCLUDE,
  RecurringRuleWithRelations,
} from './prisma-types';
import { TransactionCoreService } from '@transaction-core/transaction-core.service';
import { getToday } from '@common/dates/today';
import {
  getDueDates,
  getLastSkippedDate,
  hasRuleEnded,
} from './recurring-dates';

@Injectable()
export class RecurringService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transactionCore: TransactionCoreService,
  ) {}

  // ─── CRUD ──────────────────────────────────────────────────────────────────

  async getRecurringRules(userId: number, filters: FilterRecurringRuleDto) {
    const { type, frequency, isActive, categoryId, bankAccountId } = filters;
    const page = filters.page ?? 1;
    const limit = filters.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.RecurringRuleWhereInput = { userId };

    if (type) where.type = type;
    if (frequency) where.frequency = frequency;
    if (isActive !== undefined) where.isActive = isActive;
    if (categoryId) where.categoryId = categoryId;
    if (bankAccountId) where.bankAccountId = bankAccountId;

    const [rules, total] = await Promise.all([
      this.prisma.recurringRule.findMany({
        where,
        orderBy: { createdDate: 'desc' },
        skip,
        take: limit,
        include: RECURRING_RULE_INCLUDE,
      }),
      this.prisma.recurringRule.count({ where }),
    ]);

    return {
      data: rules,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getRecurringRule(
    id: number,
    userId: number,
  ): Promise<RecurringRuleWithRelations> {
    const rule = await this.findRuleOrThrow(id);
    this.checkOwnership(rule.userId, userId);
    return rule;
  }

  async createRecurringRule(
    userId: number,
    dto: ICreateRecurringRule,
  ): Promise<RecurringRuleWithRelations> {
    if (dto.type === RecurringType.TRANSFER) {
      // Transfer validation
      if (!dto.fromAccountId || !dto.toAccountId) {
        throw new BadRequestException(
          'fromAccountId and toAccountId are required for TRANSFER recurring rules',
        );
      }
      if (dto.fromAccountId === dto.toAccountId) {
        throw new BadRequestException(
          'Source and destination accounts must be different',
        );
      }
      await this.verifyBankAccountOwnership(dto.fromAccountId, userId);
      await this.verifyBankAccountOwnership(dto.toAccountId, userId);
    } else {
      // Income/expense validation
      if (!dto.categoryId) {
        throw new BadRequestException(
          'categoryId is required for INCOME and EXPENSE recurring rules',
        );
      }
      await this.verifyCategoryOwnership(dto.categoryId, userId);
      if (dto.bankAccountId) {
        await this.verifyBankAccountOwnership(dto.bankAccountId, userId);
      }
      if (dto.cardAccountId) {
        await this.verifyCardAccountOwnership(dto.cardAccountId, userId);
      }
    }

    return this.prisma.recurringRule.create({
      data: {
        description: dto.description,
        amount: dto.amount,
        type: dto.type,
        frequency: dto.frequency,
        startDate: new Date(dto.startDate),
        endDate: dto.endDate ? new Date(dto.endDate) : null,
        lastGeneratedDate: dto.lastGeneratedDate
          ? new Date(dto.lastGeneratedDate)
          : null,
        dayOfMonth: dto.dayOfMonth ?? null,
        dayOfWeek: dto.dayOfWeek ?? null,
        note: dto.note ?? '',
        isActive: dto.isActive ?? true,
        userId,
        categoryId: dto.categoryId ?? null,
        bankAccountId: dto.bankAccountId ?? null,
        cardAccountId: dto.cardAccountId ?? null,
        fromAccountId: dto.fromAccountId ?? null,
        toAccountId: dto.toAccountId ?? null,
      },
      include: RECURRING_RULE_INCLUDE,
    });
  }

  async updateRecurringRule(
    id: number,
    userId: number,
    dto: IUpdateRecurringRule,
  ): Promise<RecurringRuleWithRelations> {
    const rule = await this.findRuleOrThrow(id);
    this.checkOwnership(rule.userId, userId);

    if (dto.categoryId) {
      await this.verifyCategoryOwnership(dto.categoryId, userId);
    }
    if (dto.bankAccountId) {
      await this.verifyBankAccountOwnership(dto.bankAccountId, userId);
    }
    if (dto.cardAccountId) {
      await this.verifyCardAccountOwnership(dto.cardAccountId, userId);
    }

    const isReactivated = !rule.isActive && dto.isActive === true;
    const hasNewFrequency = !!dto.frequency && dto.frequency !== rule.frequency;
    const hasNewStartDate =
      !!dto.startDate &&
      new Date(dto.startDate).getTime() !== rule.startDate.getTime();
    const hasEnded = hasRuleEnded(rule.endDate, getToday());
    const startsFromToday =
      isReactivated || hasNewFrequency || hasNewStartDate || hasEnded;

    return this.prisma.recurringRule.update({
      where: { id },
      data: {
        ...dto,
        startDate: dto.startDate ? new Date(dto.startDate) : undefined,
        endDate: dto.endDate ? new Date(dto.endDate) : undefined,
        lastGeneratedDate: startsFromToday
          ? getLastSkippedDate(rule.lastGeneratedDate)
          : undefined,
        updateDate: new Date(),
      },
      include: RECURRING_RULE_INCLUDE,
    });
  }

  async deleteRecurringRule(
    id: number,
    userId: number,
  ): Promise<{ message: string }> {
    const rule = await this.findRuleOrThrow(id);
    this.checkOwnership(rule.userId, userId);
    await this.prisma.recurringRule.delete({ where: { id } });
    return { message: 'Recurring rule deleted successfully' };
  }

  // ─── Generation ────────────────────────────────────────────────────────────

  async generateDueTransactions(
    userId: number,
  ): Promise<{ generated: number; message: string }> {
    const today = getToday();

    const rules = await this.prisma.recurringRule.findMany({
      where: { userId, isActive: true },
    });

    let generated = 0;

    for (const rule of rules) {
      if (rule.startDate > today) continue;
      if (hasRuleEnded(rule.endDate, today)) continue;

      const dueDates = getDueDates({
        frequency: rule.frequency,
        startDate: rule.startDate,
        lastGeneratedDate: rule.lastGeneratedDate,
        today,
      });
      if (dueDates.length === 0) continue;

      if (rule.type === RecurringType.TRANSFER) {
        await this.generateTransferInstances(rule, dueDates, userId);
      } else {
        const count = await this.transactionCore.createMany(
          dueDates.map((date) => ({
            amount: rule.amount,
            date,
            description: rule.description,
            note: rule.note,
            recurrent: true,
            type:
              rule.type === RecurringType.INCOME
                ? TransactionType.INCOME
                : TransactionType.EXPENSE,
            userId,
            categoryId: rule.categoryId ?? undefined,
            bankAccountId: rule.bankAccountId ?? undefined,
            cardAccountId: rule.cardAccountId ?? undefined,
            recurringRuleId: rule.id,
          })),
        );
        generated += count;
      }

      await this.prisma.recurringRule.update({
        where: { id: rule.id },
        data: { lastGeneratedDate: dueDates[dueDates.length - 1] },
      });
    }

    return {
      generated,
      message: `Generated ${generated} transaction${generated !== 1 ? 's' : ''}`,
    };
  }

  private async generateTransferInstances(
    rule: RecurringRule,
    dueDates: Date[],
    userId: number,
  ): Promise<void> {
    if (!rule.fromAccountId || !rule.toAccountId) {
      throw new BadRequestException(
        'Transfer recurring rule is missing fromAccountId or toAccountId',
      );
    }

    const fromAccountId = rule.fromAccountId;
    const toAccountId = rule.toAccountId;

    for (const date of dueDates) {
      const transferDetail = await this.prisma.transferDetail.create({
        data: {
          fromAccountId,
          toAccountId,
        },
      });

      await this.transactionCore.createMany([
        {
          amount: rule.amount,
          date,
          description: rule.description,
          note: rule.note,
          recurrent: true,
          type: TransactionType.TRANSFER,
          userId,
          bankAccountId: fromAccountId,
          recurringRuleId: rule.id,
          transferDetailId: transferDetail.id,
        },
        {
          amount: rule.amount,
          date,
          description: rule.description,
          note: rule.note,
          recurrent: true,
          type: TransactionType.TRANSFER,
          userId,
          bankAccountId: toAccountId,
          recurringRuleId: rule.id,
          transferDetailId: transferDetail.id,
        },
      ]);
    }
  }

  // ─── Ownership helpers ─────────────────────────────────────────────────────

  private async findRuleOrThrow(
    id: number,
  ): Promise<RecurringRuleWithRelations> {
    const rule = await this.prisma.recurringRule.findUnique({
      where: { id },
      include: RECURRING_RULE_INCLUDE,
    });

    if (!rule) {
      throw new NotFoundException(`Recurring rule with id ${id} not found`);
    }

    return rule;
  }

  private checkOwnership(
    resourceUserId: number | null | undefined,
    requestUserId: number,
  ): void {
    if (resourceUserId !== requestUserId) {
      throw new ForbiddenException('You do not have access to this resource');
    }
  }

  private async verifyCategoryOwnership(
    categoryId: number,
    userId: number,
  ): Promise<void> {
    const category = await this.prisma.category.findUnique({
      where: { id: categoryId },
    });
    if (!category) {
      throw new NotFoundException(`Category with id ${categoryId} not found`);
    }
    if (category.userId !== userId) {
      throw new ForbiddenException('You do not have access to this category');
    }
  }

  private async verifyBankAccountOwnership(
    bankAccountId: number,
    userId: number,
  ): Promise<void> {
    const account = await this.prisma.bankAccount.findUnique({
      where: { id: bankAccountId },
    });
    if (!account) {
      throw new NotFoundException(
        `Bank account with id ${bankAccountId} not found`,
      );
    }
    if (account.userId !== userId) {
      throw new ForbiddenException(
        'You do not have access to this bank account',
      );
    }
  }

  private async verifyCardAccountOwnership(
    cardAccountId: number,
    userId: number,
  ): Promise<void> {
    const card = await this.prisma.cardAccount.findUnique({
      where: { id: cardAccountId },
    });
    if (!card) {
      throw new NotFoundException(`Card with id ${cardAccountId} not found`);
    }
    if (card.userId !== userId) {
      throw new ForbiddenException('You do not have access to this card');
    }
  }
}
