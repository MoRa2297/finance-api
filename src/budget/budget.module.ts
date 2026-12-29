import { Module } from '@nestjs/common';
import { BudgetService } from './budget.service';
import { BudgetController } from './budget.controller';
import { PrismaModule } from '@prisma-client/prisma.module';
import { TransactionCoreModule } from '@transaction-core/transaction-core.module';

@Module({
  imports: [PrismaModule, TransactionCoreModule],
  controllers: [BudgetController],
  providers: [BudgetService],
})
export class BudgetModule {}
