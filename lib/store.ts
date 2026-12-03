import { database } from "./database";

export const demo = process.env.VERCEL_ENV !== "production" && !process.env.DATABASE_URL && !process.env.EFFI_API_KEY &&
  (process.env.NOMADA_DEMO === "true" || (process.env.NODE_ENV === "development" && process.env.NOMADA_DEMO !== "false"));
export { database };

export function isForeignKeyViolation(error: unknown) {
  return error instanceof Error && "code" in error && error.code === "23503";
}
