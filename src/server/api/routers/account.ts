import { z } from "zod";
import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import { deleteUserData } from "~/server/store";

export const accountRouter = createTRPCRouter({
  // Deletes the signed-in user's data; the session email is the only input that counts
  delete: protectedProcedure
    .input(z.object({ confirm: z.literal("DELETE") }))
    .mutation(async ({ ctx }) => {
      const result = await deleteUserData(ctx.session.user.email);
      console.log(
        `🗑️ [account.delete] Deleted user data (${result.sharesDeleted} shares deleted, left ${result.sharesLeft})`,
      );
      return { success: true, ...result };
    }),
});
