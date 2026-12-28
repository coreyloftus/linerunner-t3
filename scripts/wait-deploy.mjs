/**
 * Waits for the Vercel deployment of a commit and prints its result.
 * Exits 1 if the deployment fails or does not finish in 5 minutes.
 *
 * Usage: node scripts/wait-deploy.mjs         (latest commit on origin/main)
 *        node scripts/wait-deploy.mjs <ref>   (any pushed branch or commit)
 */

import { execFileSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const run = (command, ...args) => execFileSync(command, args, { encoding: "utf8" }).trim();

const ref = process.argv[2] ?? "origin/main";
if (ref.startsWith("origin/")) run("git", "fetch", "--quiet", "origin");
const sha = run("git", "rev-parse", "--verify", `${ref}^{commit}`);
const deadline = Date.now() + 5 * 60_000;

// Vercel reports each deployment as a commit status, so this never depends on CLI table output.
while (true) {
  const { statuses } = JSON.parse(run("gh", "api", `repos/{owner}/{repo}/commits/${sha}/status`));
  const vercel = statuses.find((status) => status.context === "Vercel");
  if (vercel && vercel.state !== "pending") {
    console.log(`${vercel.state} ${sha.slice(0, 7)} ${vercel.target_url}`);
    process.exit(vercel.state === "success" ? 0 : 1);
  }
  if (Date.now() > deadline) {
    console.error(`No finished Vercel deployment for ${sha.slice(0, 7)} after 5 minutes.`);
    process.exit(1);
  }
  await sleep(3000);
}
