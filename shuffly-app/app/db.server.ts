import { PrismaClient } from "@prisma/client";

declare global {
  // eslint-disable-next-line no-var
  var prismaGlobal: PrismaClient;
}

if (process.env.NODE_ENV !== "production") {
  if (!global.prismaGlobal) {
    global.prismaGlobal = new PrismaClient();
  }
}

const prisma = global.prismaGlobal ?? new PrismaClient();

// SQLite's default rollback journal blocks every reader while anything
// writes, so one long write (a big shuffle's bookkeeping) stalled webhook
// handlers until Shopify gave up on them (2026-11-30). WAL lets reads run
// alongside a write, and busy_timeout makes a waiting writer retry instead of
// failing at once. journal_mode=WAL is stored in the database file, so this
// only changes something the first time; busy_timeout is per connection and
// best-effort. Fire-and-forget: a failure here only loses the optimisation.
// PRAGMAs return rows, so they go through $queryRawUnsafe.
prisma
  .$queryRawUnsafe("PRAGMA journal_mode = WAL;")
  .then(() => prisma.$queryRawUnsafe("PRAGMA busy_timeout = 5000;"))
  .catch((err) => console.error("[db] couldn't enable SQLite WAL mode:", err));

export default prisma;
