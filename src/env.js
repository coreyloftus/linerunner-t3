import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

export const env = createEnv({
  server: {
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    NEXTAUTH_SECRET:
      process.env.NODE_ENV === "production"
        ? z.string()
        : z.string().optional(),
    NEXTAUTH_URL: z.preprocess(
      // Vercel deployments fall back to VERCEL_URL, which has no protocol
      (str) => process.env.VERCEL_URL ?? str,
      process.env.VERCEL ? z.string() : z.string().url(),
    ),
    GOOGLE_CLIENT_ID: z.string(),
    GOOGLE_CLIENT_SECRET: z.string(),
    DISCORD_CLIENT_ID: z.string(),
    DISCORD_CLIENT_SECRET: z.string(),
    FIREBASE_PROJECT_ID: z.string(),
    FIREBASE_SERVICE_ACCOUNT_KEY: z.string(),
    // Melody import (PDF → notes via Claude); optional so the app runs without it
    ANTHROPIC_API_KEY: z.string().optional(),
    MELODY_EXTRACTION_MODEL: z.string().optional(),
  },

  client: {},
  runtimeEnv: {
    NODE_ENV: process.env.NODE_ENV,
    NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET,
    NEXTAUTH_URL: process.env.NEXTAUTH_URL,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    DISCORD_CLIENT_ID: process.env.DISCORD_CLIENT_ID,
    DISCORD_CLIENT_SECRET: process.env.DISCORD_CLIENT_SECRET,
    FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID,
    FIREBASE_SERVICE_ACCOUNT_KEY: process.env.FIREBASE_SERVICE_ACCOUNT_KEY,
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
    MELODY_EXTRACTION_MODEL: process.env.MELODY_EXTRACTION_MODEL,
  },
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
  // Empty strings count as unset
  emptyStringAsUndefined: true,
});
