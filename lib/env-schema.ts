import { z } from "zod";

export const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  SESSION_SECRET: z.string().min(32),
  DEV_SIGN_IN: z.enum(["true", "false"]).transform((value) => value === "true"),
  /** Not needed on localhost, where the app prints the sign-in code. */
  RESEND_API_KEY: z
    .string()
    .optional()
    .transform((value) => value || undefined),
  RESEND_URL: z.url(),
  EMAIL_FROM: z.string().min(3),
  /** The app's own number. Empty: people cannot answer on WhatsApp, and no page mentions it. */
  WHATSAPP_NUMBER: z
    .string()
    .default("")
    .transform((value) => value.replace(/\D/g, "")),
  /** The rest comes from Meta, except the verify token, which you make up. Needed only with a number. */
  WHATSAPP_NUMBER_ID: z.string().default(""),
  WHATSAPP_ACCESS_TOKEN: z.string().default(""),
  WHATSAPP_APP_SECRET: z.string().default(""),
  WHATSAPP_VERIFY_TOKEN: z.string().default(""),
  WHATSAPP_URL: z.url().default("https://graph.facebook.com/v26.0"),
});

export type AppEnv = z.infer<typeof envSchema>;

/** Names each bad value, but never prints one, because it can be a secret. */
export function parseEnv(source: Record<string, unknown>): AppEnv {
  const result = envSchema.safeParse(source);
  if (result.success) return result.data;
  const names = [...new Set(result.error.issues.map((issue) => String(issue.path[0])))];
  throw new Error(`Missing or wrong settings: ${names.join(", ")}. Run scripts/setup.sh.`);
}
