import { ApiProperty } from '@nestjs/swagger';
import { IsInt } from 'class-validator';
import { IsBudgetAmount } from './is-budget-amount.decorator';

export class CreateBudgetDto {
  @ApiProperty({ example: 1 })
  @IsInt()
  categoryId: number;

  @ApiProperty({ example: 250.5 })
  @IsBudgetAmount()
  amount: number;
}
