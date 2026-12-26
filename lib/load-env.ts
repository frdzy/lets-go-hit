import { existsSync } from "node:fs";

/**
 * Loads .env.local for config files and scripts. Values from the shell win.
 * App code must not use this. It reads settings from lib/env.ts.
 */
export function loadEnv() {
  const path = new URL("../.env.local", import.meta.url);
  if (existsSync(path)) process.loadEnvFile(path);
}
