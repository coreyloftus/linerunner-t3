import { createCallerFactory, createTRPCRouter } from "~/server/api/trpc";
import { scriptData } from "./routers/scriptData";
import { firebaseRouter } from "./routers/firebase";
import { melodyRouter } from "./routers/melody";
import { lastSpotRouter } from "./routers/lastSpot";
import { shareRouter } from "./routers/share";
import { accountRouter } from "./routers/account";

/**
 * This is the primary router for your server.
 *
 * All routers added in /api/routers should be manually added here.
 */
export const appRouter = createTRPCRouter({
  scriptData: scriptData,
  firebase: firebaseRouter,
  melody: melodyRouter,
  lastSpot: lastSpotRouter,
  share: shareRouter,
  account: accountRouter,
});

// export type definition of API
export type AppRouter = typeof appRouter;

/**
 * Create a server-side caller for the tRPC API.
 * @example
 * const trpc = createCaller(createContext);
 */
export const createCaller = createCallerFactory(appRouter);
