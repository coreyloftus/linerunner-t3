import Anthropic from "@anthropic-ai/sdk";
import { TRPCError } from "@trpc/server";
import { env } from "~/env";

export const pdfImportEnabled = () => !!env.ANTHROPIC_API_KEY;

export const pdfImportNotSetUp = () =>
  new TRPCError({ code: "PRECONDITION_FAILED", message: "PDF import is not set up yet." });

export function anthropicClient() {
  if (!env.ANTHROPIC_API_KEY) throw pdfImportNotSetUp();
  return new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
}

const NAMES = {
  script: { feature: "PDF import", reader: "script reader" },
  music: { feature: "Melody import", reader: "music reader" },
} as const;

/** Turn Claude API failures into messages a user can act on */
export const toTRPCError = (err: unknown, kind: keyof typeof NAMES): TRPCError => {
  if (err instanceof TRPCError) return err;
  const { feature, reader } = NAMES[kind];
  console.error(`[${kind} import] extraction failed:`, err);
  if (
    err instanceof Anthropic.AuthenticationError ||
    err instanceof Anthropic.PermissionDeniedError
  ) {
    return new TRPCError({
      code: "PRECONDITION_FAILED",
      message: `${feature} is misconfigured: the API key was rejected.`,
    });
  }
  if (err instanceof Anthropic.RateLimitError) {
    return new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Too many imports right now. Try again in a minute.",
    });
  }
  if (err instanceof Anthropic.BadRequestError) {
    return new TRPCError({
      code: "BAD_REQUEST",
      message: `The ${reader} could not open this PDF.`,
    });
  }
  return new TRPCError({
    code: "INTERNAL_SERVER_ERROR",
    message: `The ${reader} failed. Try again.`,
  });
};
