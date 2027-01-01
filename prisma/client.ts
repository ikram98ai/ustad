import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "./generated/client";

// When a query doesn't fit the schema, Prisma's error quotes all of its data, such
// as a message's text. Next and our own log write errors down, so keep only the
// last line, which says what was wrong.
const withoutData = (client: PrismaClient) =>
  client.$extends({
    query: {
      async $allOperations({ args, query }) {
        try {
          return await query(args);
        } catch (error) {
          if (error instanceof Prisma.PrismaClientValidationError) {
            const full = error.message;
            const short = full.trim().split("\n").pop()!;
            error.message = short;
            error.stack = error.stack?.replace(full, short);
          }
          throw error;
        }
      },
    },
  }) as unknown as PrismaClient;

const prismaClientSingleton = () => {
  const adapter = new PrismaPg({
    connectionString: process.env.DATABASE_URL!,
  });
  const client = new PrismaClient({ adapter });
  return withoutData(client);
};

type PrismaClientSingleton = ReturnType<typeof prismaClientSingleton>;

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClientSingleton | undefined;
};

const prisma = globalForPrisma.prisma ?? prismaClientSingleton();

export default prisma;

// Single import point for models, enums, and types across the app.
// Types and enums live in prisma/models.ts (browser-safe entry).

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
