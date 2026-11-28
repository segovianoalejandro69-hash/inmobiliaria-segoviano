import { PrismaClient } from '@prisma/client';

/** Cliente Prisma único (evita agotar el pool de conexiones en recarga caliente). */
const globalForPrisma = globalThis as unknown as { nexoPrisma?: PrismaClient };

export const prisma: PrismaClient =
  globalForPrisma.nexoPrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'test' ? [] : ['error', 'warn'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.nexoPrisma = prisma;
}

export async function disconnectPrisma(): Promise<void> {
  await prisma.$disconnect();
}

/** Comprobación ligera de conectividad usada por health y por los workers. */
export async function databaseAlive(): Promise<boolean> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}
