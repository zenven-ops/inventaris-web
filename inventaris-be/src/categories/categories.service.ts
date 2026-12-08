import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { handlePrismaError } from '../common/prisma-error.js';
import { CreateCategoryDto } from './dto/create-category.dto.js';
import { UpdateCategoryDto } from './dto/update-category.dto.js';

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.category.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { products: true } } },
    });
  }

  async findOne(id: string) {
    const category = await this.prisma.category.findUnique({ where: { id } });
    if (!category) {
      throw new NotFoundException(`Kategori dengan id ${id} tidak ditemukan`);
    }
    return category;
  }

  async create(dto: CreateCategoryDto) {
    try {
      return await this.prisma.category.create({ data: dto });
    } catch (e) {
      handlePrismaError(e, 'Kategori');
    }
  }

  async update(id: string, dto: UpdateCategoryDto) {
    try {
      return await this.prisma.category.update({ where: { id }, data: dto });
    } catch (e) {
      handlePrismaError(e, 'Kategori');
    }
  }

  async remove(id: string) {
    const dipakai = await this.prisma.product.count({
      where: { categoryId: id },
    });
    if (dipakai > 0) {
      throw new ConflictException(
        `Kategori masih dipakai oleh ${dipakai} produk`,
      );
    }
    try {
      await this.prisma.category.delete({ where: { id } });
    } catch (e) {
      handlePrismaError(e, 'Kategori');
    }
  }
}
