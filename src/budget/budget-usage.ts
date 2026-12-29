import type { TBudgetWithCategory } from './budget-with-category';
import { roundToCents } from './cents';

export interface IBudgetUsage {
  id: number;
  amount: number;
  spent: number;
  remaining: number;
  category: TBudgetWithCategory['category'];
}

const getUsedShare = ({ spent, amount }: IBudgetUsage): number =>
  spent / amount;

export const toBudgetUsage = (
  { id, amount, category }: TBudgetWithCategory,
  expenseTotal: number,
): IBudgetUsage => {
  const spent = roundToCents(expenseTotal);
  const remaining = roundToCents(amount - spent);

  return { id, amount, spent, remaining, category };
};

export const sortByUsedShare = (budgets: IBudgetUsage[]): IBudgetUsage[] =>
  [...budgets].sort((a, b) => getUsedShare(b) - getUsedShare(a));
