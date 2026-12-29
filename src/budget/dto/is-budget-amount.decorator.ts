import { ValidateBy } from 'class-validator';
import { roundToCents } from '../cents';

const isBudgetAmount = (value: unknown): boolean =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value > 0 &&
  value === roundToCents(value);

// IsNumber({ maxDecimalPlaces }) of class-validator 0.14 throws on 1e-7, which becomes a 500.
export const IsBudgetAmount = (): PropertyDecorator =>
  ValidateBy({
    name: 'isBudgetAmount',
    validator: {
      validate: isBudgetAmount,
      defaultMessage: () =>
        'amount must be a positive number with at most two decimals',
    },
  });
