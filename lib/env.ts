import "@tanstack/react-start/server-only";
import { env } from "cloudflare:workers";
import { parseEnv, type AppEnv } from "./env-schema.ts";

let parsed: AppEnv | undefined;

/** The only place where the app reads its settings. */
export const getEnv = (): AppEnv => (parsed ??= parseEnv(env as unknown as Record<string, unknown>));
