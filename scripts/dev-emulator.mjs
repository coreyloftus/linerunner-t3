/**
 * Runs the app against a local Firestore emulator with a signed-in test user.
 * It uses placeholder credentials, so it needs no .env and cannot reach production.
 *
 * Usage: npm run dev:emulator            (next dev)
 *        npm run dev:emulator -- --start (next build, then next start)
 */

import { spawn, spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { connect, createServer } from "node:net";
import { homedir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, "..");
const next = require.resolve("next/dist/bin/next");
const USER = { name: "Test Actor", email: "actor@example.test", sub: "test-actor" };
const PROJECT_ID = "demo-linerunner";
const DEADLINE_MS = 60_000;

const children = [];
const stop = (code) => {
  for (const child of children) child.kill("SIGTERM");
  process.exit(code);
};
const fail = (message) => {
  console.error(message);
  stop(1);
};
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));

const freePort = () =>
  new Promise((resolve, reject) => {
    const server = createServer().once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

const portOpen = (port) =>
  new Promise((resolve) => {
    const socket = connect(port, "127.0.0.1");
    socket.once("connect", () => { socket.destroy(); resolve(true); });
    socket.once("error", () => resolve(false));
  });

function start(name, command, args, options) {
  const child = spawn(command, args, { cwd: root, ...options });
  child.once("error", (error) => fail(`${name} did not start: ${error.message}`));
  child.once("exit", (code) => fail(`${name} exited early (code ${code}).`));
  children.push(child);
}

async function waitFor(name, check) {
  const deadline = Date.now() + DEADLINE_MS;
  while (!(await check())) {
    if (Date.now() > deadline) fail(`${name} was not ready after ${DEADLINE_MS / 1000}s.`);
    await sleep(100);
  }
}

// firebase-tools now needs Java 25, but the emulator jar it cached runs on older versions.
function emulatorJar() {
  const dir = path.join(homedir(), ".cache/firebase/emulators");
  let jars = [];
  try {
    jars = readdirSync(dir).filter((file) => /^cloud-firestore-emulator-.*\.jar$/.test(file));
  } catch {}
  const latest = jars.sort((a, b) => a.localeCompare(b, "en", { numeric: true })).at(-1);
  if (!latest) fail("No Firestore emulator found. Run: npx firebase-tools setup:emulators:firestore");
  return path.join(dir, latest);
}

const firestorePort = await freePort();
const port = Number(process.env.PORT) || (await freePort());
if (await portOpen(port)) fail(`Port ${port} is already in use.`);
const url = `http://localhost:${port}`;

// Real environment values win over .env files, so every credential is set here.
const env = {
  ...process.env,
  SKIP_ENV_VALIDATION: "1",
  FIRESTORE_EMULATOR_HOST: `127.0.0.1:${firestorePort}`,
  FIREBASE_PROJECT_ID: PROJECT_ID,
  FIREBASE_SERVICE_ACCOUNT_KEY: "",
  ANTHROPIC_API_KEY: "",
  NEXTAUTH_SECRET: "local-emulator-only",
  NEXTAUTH_URL: url,
  GOOGLE_CLIENT_ID: "local-test",
  GOOGLE_CLIENT_SECRET: "local-test",
  DISCORD_CLIENT_ID: "local-test",
  DISCORD_CLIENT_SECRET: "local-test",
};

start("Firestore emulator", "java", ["-jar", emulatorJar(), "--host", "127.0.0.1", "--port", `${firestorePort}`], { stdio: "ignore" });

const production = process.argv.includes("--start");
if (production && spawnSync(process.execPath, [next, "build"], { cwd: root, env, stdio: "inherit" }).status !== 0) {
  fail("next build failed.");
}

// The app retries for over a minute when Firestore is down, so wait for it first.
await waitFor("Firestore emulator", () => portOpen(firestorePort));

process.env.FIRESTORE_EMULATOR_HOST = env.FIRESTORE_EMULATOR_HOST;
const { initializeApp } = await import("firebase-admin/app");
const { getFirestore } = await import("firebase-admin/firestore");
const show = JSON.parse(readFileSync(path.join(root, "data/sceneData/the-importance-of-being-earnest.json"), "utf8"));
await getFirestore(initializeApp({ projectId: PROJECT_ID }), "scripts")
  .collection("users").doc(USER.email).collection("uploaded_data")
  .add({ ...show, project: "Emulator Test Show" });

start("Next.js", process.execPath, [next, production ? "start" : "dev", "-p", `${port}`, "-H", "localhost"], { env, stdio: "inherit" });
await waitFor("Next.js", () => fetch(url).then((response) => response.ok, () => false));

const { encode } = require("next-auth/jwt");
const token = await encode({ token: { ...USER, id: USER.sub, emailVerified: true }, secret: env.NEXTAUTH_SECRET });
console.log(`\nREADY ${url}\nSigned in as ${USER.email} with this cookie:\nnext-auth.session-token=${token}`);
