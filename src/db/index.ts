import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export const databaseUrl = () => process.env.DATABASE_URL ?? "postgres://app@localhost:5432/state_me";

const g = globalThis as unknown as { __smePg?: ReturnType<typeof postgres> };
const client = g.__smePg ?? postgres(databaseUrl(), { max: Number(process.env.DB_POOL_MAX ?? 10), prepare: false, connect_timeout: 5, onnotice: () => {} });
if (process.env.NODE_ENV !== "production") g.__smePg = client;

export const db = drizzle(client, { schema });
export const pg = client;
export { schema };
export type DB = typeof db;
