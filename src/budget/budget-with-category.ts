import { Prisma } from '@prisma/client';
import { CATEGORY_INCLUDE } from '@category/category-include.constant';

export const BUDGET_INCLUDE = {
  category: { include: CATEGORY_INCLUDE },
} satisfies Prisma.BudgetInclude;

export type TBudgetWithCategory = Prisma.BudgetGetPayload<{
  include: typeof BUDGET_INCLUDE;
}>;
