import { z } from "zod";

export const envSchema = z.object({
  HYPERDRIVE: z.object({ connectionString: z.string().min(1) }),
  SESSION_SECRET: z.string().min(32),
  DEV_SIGN_IN: z.enum(["true", "false"]).transform((value) => value === "true"),
  /** Not needed on localhost, where the app prints the sign-in code. */
  RESEND_API_KEY: z
    .string()
    .optional()
    .transform((value) => value || undefined),
  RESEND_URL: z.url(),
  EMAIL_FROM: z.string().min(3),
});

export type AppEnv = z.infer<typeof envSchema>;

/** Names each bad value, but never prints one, because it can be a secret. */
export function parseEnv(source: Record<string, unknown>): AppEnv {
  const result = envSchema.safeParse({
    ...Object.fromEntries(Object.keys(envSchema.shape).map((name) => [name, source[name]])),
    HYPERDRIVE: source.HYPERDRIVE && {
      connectionString: (source.HYPERDRIVE as { connectionString: string }).connectionString,
    },
  });
  if (result.success) return result.data;
  const names = [...new Set(result.error.issues.map((issue) => String(issue.path[0])))];
  throw new Error(`Missing or wrong settings: ${names.join(", ")}. Run scripts/setup.sh.`);
}
