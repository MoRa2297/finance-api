import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  ParseIntPipe,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { BudgetService } from './budget.service';
import { CreateBudgetDto, FilterBudgetDto, UpdateBudgetDto } from './dto';
import { JwtAuthGuard } from '@common/guards/jwt-auth.guard';
import {
  CurrentUser,
  CurrentUserPayload,
} from '@common/decorators/current-user.decorator';

@ApiTags('Budgets')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('budgets')
export class BudgetController {
  constructor(private readonly budgetService: BudgetService) {}

  @Get()
  @ApiOperation({
    summary: 'Get all budgets with the amount spent in a month',
  })
  getBudgets(
    @CurrentUser() user: CurrentUserPayload,
    @Query() filters: FilterBudgetDto,
  ) {
    return this.budgetService.getBudgets(user.id, filters.month);
  }

  @Post()
  @ApiOperation({ summary: 'Create the budget of an expense category' })
  createBudget(
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: CreateBudgetDto,
  ) {
    return this.budgetService.createBudget(user.id, dto);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update the amount of a budget' })
  updateBudget(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: UpdateBudgetDto,
  ) {
    return this.budgetService.updateBudget(id, user.id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a budget' })
  deleteBudget(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.budgetService.deleteBudget(id, user.id);
  }
}
