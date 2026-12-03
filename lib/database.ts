import { setTimeout as delay } from "node:timers/promises";
import { Pool, type PoolClient } from "pg";

const transientCodes = new Set([
  "ECONNREFUSED", "ECONNRESET", "EHOSTUNREACH", "ENETUNREACH", "ETIMEDOUT", "EPIPE", "EAI_AGAIN",
  "08000", "08001", "08003", "08006", "53300", "57P01", "57P02", "57P03",
]);

export function isTransientDatabaseError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if ("code" in error && typeof error.code === "string" && transientCodes.has(error.code)) return true;
  return /^(timeout exceeded when trying to connect|connection terminated(?: unexpectedly| due to connection timeout)?|timeout expired)$/i.test(error.message)
    || (error.cause instanceof Error && error.cause !== error && "code" in error.cause &&
      typeof error.cause.code === "string" && transientCodes.has(error.cause.code));
}

export async function acquireDatabaseConnection<Client>(connect: () => Promise<Client>): Promise<Client> {
  try {
    return await connect();
  } catch (error) {
    if (!isTransientDatabaseError(error)) throw error;
    await delay(200);
    return connect();
  }
}

type PoolPurpose = "app" | "sync";
const postgres = globalThis as typeof globalThis & { nomadaDatabasePools?: Partial<Record<PoolPurpose, Pool>> };
type ConnectCallback = Parameters<Pool["connect"]>[0];

class ResilientPool extends Pool {
  override connect(): Promise<PoolClient>;
  override connect(callback: ConnectCallback): void;
  override connect(callback?: ConnectCallback) {
    // Pool.query uses this callback internally. Retry checkout before it can send SQL.
    const pending = acquireDatabaseConnection(() => super.connect());
    if (!callback) return pending;
    void pending.then(
      (client) => callback(undefined, client, client.release),
      (error: Error) => callback(error, undefined, () => {}),
    );
  }
}

export function database(purpose: PoolPurpose = "app") {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL sin configurar");
  const pools = postgres.nomadaDatabasePools ??= {};
  if (pools[purpose]) return pools[purpose];
  const pool = new ResilientPool({
    connectionString,
    max: purpose === "sync" ? 2 : 5,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    allowExitOnIdle: true,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
    statement_timeout: 20000,
  });
  pool.on("error", (error: Error & { code?: string }) => {
    console.warn("PostgreSQL cerró una conexión inactiva.", error.code ?? "");
  });
  return pools[purpose] = pool;
}
