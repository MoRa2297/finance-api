import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { CategoryType } from '@prisma/client';
import { PrismaService } from '@prisma-client/prisma.service';
import { CreateCategoryDto, UpdateCategoryDto } from './dto';
import { CATEGORY_INCLUDE } from './category-include.constant';

@Injectable()
export class CategoryService {
  constructor(private readonly prisma: PrismaService) {}

  async getCategories(userId: number) {
    return this.prisma.category.findMany({
      where: { userId },
      orderBy: { createdDate: 'desc' },
      include: CATEGORY_INCLUDE,
    });
  }

  async getCategory(id: number, userId: number) {
    const category = await this.findCategoryOrThrow(id);
    this.checkOwnership(category.userId, userId);
    return category;
  }

  async createCategory(userId: number, dto: CreateCategoryDto) {
    console.log('dto: ": ', dto);
    return this.prisma.category.create({
      data: {
        name: dto.name,
        type: dto.type, // ora CategoryType, non string
        userId,
        colorId: dto.colorId,
        iconId: dto.iconId,
      },
      include: CATEGORY_INCLUDE,
    });
  }

  async updateCategory(id: number, userId: number, dto: UpdateCategoryDto) {
    const category = await this.findCategoryOrThrow(id);
    this.checkOwnership(category.userId, userId);

    if (dto.type === CategoryType.INCOME) {
      await this.verifyHasNoBudget(id);
    }

    return this.prisma.category.update({
      where: { id },
      data: {
        name: dto.name,
        type: dto.type,
        colorId: dto.colorId,
        iconId: dto.iconId,
        updateDate: new Date(),
      },
      include: CATEGORY_INCLUDE,
    });
  }

  async deleteCategory(id: number, userId: number) {
    const category = await this.findCategoryOrThrow(id);
    this.checkOwnership(category.userId, userId);
    await this.prisma.category.delete({ where: { id } });
    return { message: 'Category deleted successfully' };
  }

  private async findCategoryOrThrow(id: number) {
    const category = await this.prisma.category.findUnique({
      where: { id },
      include: CATEGORY_INCLUDE,
    });

    if (!category) {
      throw new NotFoundException(`Category with id ${id} not found`);
    }

    return category;
  }

  private async verifyHasNoBudget(categoryId: number) {
    const budget = await this.prisma.budget.findUnique({
      where: { categoryId },
    });

    if (budget) {
      throw new ConflictException(
        'A category with a budget cannot become an income category',
      );
    }
  }

  private checkOwnership(resourceUserId: number, requestUserId: number) {
    if (resourceUserId !== requestUserId) {
      throw new ForbiddenException('You do not have access to this resource');
    }
  }
}
