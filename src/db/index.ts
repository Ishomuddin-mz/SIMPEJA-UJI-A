import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

/** Hosting services that add a database themselves provide POSTGRES_URL. */
const databaseUrl = process.env.POSTGRES_URL ?? process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required");
}

/**
 * Hosted databases use their own certificates. With this flag "sslmode=require"
 * means the same as in other Postgres tools: encrypted, without a known issuer.
 */
function withHostedSsl(address: string): string {
  const url = new URL(address);
  if (url.searchParams.get("sslmode") === "require") url.searchParams.set("uselibpqcompat", "true");
  return url.toString();
}

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
};

export const pool =
  globalForDb.__arenaNextJsPostgresqlPool ??
  new Pool({
    connectionString: withHostedSsl(databaseUrl),
  });

if (process.env.NODE_ENV !== "production") {
  globalForDb.__arenaNextJsPostgresqlPool = pool;
}

export const db = drizzle(pool);

export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
