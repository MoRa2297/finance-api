import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, Matches } from 'class-validator';

// PostgreSQL has no year 0.
const MONTH_PATTERN = /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/;

export class FilterBudgetDto {
  @ApiPropertyOptional({
    example: '2026-03',
    description: 'Without it, the current month',
  })
  @Matches(MONTH_PATTERN, { message: 'month must be a real month, as YYYY-MM' })
  @IsOptional()
  month?: string;
}
