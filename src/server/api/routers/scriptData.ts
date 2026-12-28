import { z } from "zod";
import { TRPCError } from "@trpc/server";
import {
  createTRPCRouter,
  publicProcedure,
  protectedProcedure,
} from "~/server/api/trpc";
import { ScriptService, type GetAllResponse } from "~/server/scriptService";
import {
  nameSchema,
  scenesInputSchema,
  showInputSchema,
} from "~/lib/script-limits";
import { dataSourceSchema } from "~/lib/sources";
import {
  PDF_IMPORTS_PER_MONTH,
  type ScriptImportResult,
} from "~/lib/script-import";
import { extractScript } from "~/server/scriptExtraction";
import { pdfImportEnabled } from "~/server/anthropic";
import { importsUsed, pdfImportInputSchema, reserveImport, validatePdf } from "~/server/pdfImport";

export type {
  ProjectJSON,
  SceneJSON,
  LineJSON,
  GetAllResponse,
} from "~/server/scriptService";

export const scriptData = createTRPCRouter({
  getAll: publicProcedure
    .input(z.object({ dataSource: dataSourceSchema.default("local") }))
    .query(({ input, ctx }): Promise<GetAllResponse> => {
      const email = ctx.session?.user?.email ?? undefined;
      if (!email && (input.dataSource === "firestore" || input.dataSource === "shared")) {
        throw new TRPCError({ code: "UNAUTHORIZED" });
      }
      return ScriptService.getScripts(input.dataSource, email);
    }),

  // Adds scenes to the user's show, creating the show if it is new
  createScript: protectedProcedure
    .input(
      z.object({
        projectName: nameSchema("A show name"),
        scenes: scenesInputSchema.min(1),
      }),
    )
    .mutation(({ input, ctx }) =>
      ScriptService.addScenes(ctx.session.user.email, input.projectName, input.scenes),
    ),

  updateScript: protectedProcedure
    .input(
      z.object({
        projectName: nameSchema("A show name"),
        sceneTitle: nameSchema("A scene title"),
        updatedScript: showInputSchema,
      }),
    )
    .mutation(({ input, ctx }) =>
      ScriptService.updateScript(
        ctx.session.user.email,
        input.projectName,
        input.sceneTitle,
        input.updatedScript,
      ),
    ),

  // Whether PDF import is on, and how many imports are left this month
  pdfImportStatus: protectedProcedure.query(async ({ ctx }) => {
    const used = await importsUsed(ctx.session.user.email);
    return {
      enabled: pdfImportEnabled(),
      limit: PDF_IMPORTS_PER_MONTH,
      remaining: Math.max(0, PDF_IMPORTS_PER_MONTH - used),
    };
  }),

  extractFromPdf: protectedProcedure
    .input(pdfImportInputSchema)
    .mutation(async ({ ctx, input }): Promise<ScriptImportResult> => {
      validatePdf(input.pdfBase64);
      // Reserve first so two tabs can't both take the last import
      const remaining = await reserveImport(ctx.session.user.email);
      const result = await extractScript(input.pdfBase64, input.fileName);
      return { ...result, remaining };
    }),
});
