import { createCallerFactory, createTRPCRouter } from "~/server/api/trpc";
import { scriptData } from "./routers/scriptData";
import { melodyRouter } from "./routers/melody";
import { lastSpotRouter } from "./routers/lastSpot";
import { shareRouter } from "./routers/share";
import { accountRouter } from "./routers/account";

export const appRouter = createTRPCRouter({
  scriptData: scriptData,
  melody: melodyRouter,
  lastSpot: lastSpotRouter,
  share: shareRouter,
  account: accountRouter,
});

export type AppRouter = typeof appRouter;

export const createCaller = createCallerFactory(appRouter);
