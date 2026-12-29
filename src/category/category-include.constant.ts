import { Prisma } from '@prisma/client';

export const CATEGORY_INCLUDE = {
  categoryColor: true,
  categoryIcon: true,
} satisfies Prisma.CategoryInclude;
