import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';

export function handlePrismaError(error: unknown, entity: string): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case 'P2025':
        throw new NotFoundException(`${entity} tidak ditemukan`);
      case 'P2002':
        throw new ConflictException(
          `${entity} dengan nilai tersebut sudah ada`,
        );
      case 'P2003':
        throw new BadRequestException(
          `Relasi tidak valid: kategori tidak ada, atau data masih dipakai data lain`,
        );
    }
  }
  throw error;
}
