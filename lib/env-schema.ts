import { z } from "zod";

export const envSchema = z.object({
  HYPERDRIVE: z.object({ connectionString: z.string().min(1) }),
  SESSION_SECRET: z.string().min(32),
  DEV_SIGN_IN: z.enum(["true", "false"]).transform((value) => value === "true"),
});

export type AppEnv = z.infer<typeof envSchema>;

/** Names each bad value, but never prints one, because it can be a secret. */
export function parseEnv(source: Record<string, unknown>): AppEnv {
  const result = envSchema.safeParse({
    HYPERDRIVE: source.HYPERDRIVE && {
      connectionString: (source.HYPERDRIVE as { connectionString: string }).connectionString,
    },
    SESSION_SECRET: source.SESSION_SECRET,
    DEV_SIGN_IN: source.DEV_SIGN_IN,
  });
  if (result.success) return result.data;
  const names = [...new Set(result.error.issues.map((issue) => String(issue.path[0])))];
  throw new Error(`Missing or wrong settings: ${names.join(", ")}. Run scripts/setup.sh.`);
}
