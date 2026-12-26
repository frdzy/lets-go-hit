/**
 * Writes .env.local for each app, then runs the app's own "setup:app" script.
 * scripts/setup.sh calls this file. It uses only what Node ships with.
 */
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { connect } from "node:net";
import { userInfo } from "node:os";
import { basename, join, relative } from "node:path";
import { dropEnvKeys, readEnvFile, setEnvValues, writeEnvFile, type Env } from "./lib/env-file.ts";
import { databaseName, slug } from "./lib/names.ts";
import { pickPort } from "./lib/ports.ts";
import { findApps, findCheckouts, projectRoot, readProjectName, withLock, type App } from "./lib/project.ts";

/** Values that belong to one checkout. Setup never copies them from another one. */
const PORT_KEYS = ["PORT", "E2E_PORT"];
const DATABASE_KEYS = ["DATABASE_URL", "DATABASE_URL_UNPOOLED", "TEST_DATABASE_URL", "E2E_DATABASE_URL"];

const apps = findApps();
const projectName = readProjectName();
/** Cloudflare's local tools refuse an address without a password, even when Postgres needs none. */
const server = new URL(
  process.env.LOCAL_POSTGRES_URL ??
    `postgres://${encodeURIComponent(userInfo().username)}:local@127.0.0.1:5432`,
);

function ping(): Promise<boolean> {
  return new Promise((done) => {
    const socket = connect({ host: server.hostname, port: Number(server.port || 5432) });
    const finish = (ok: boolean) => {
      socket.destroy();
      done(ok);
    };
    socket.setTimeout(1000, () => finish(false));
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

const databaseUrl = (name: string) => {
  const url = new URL(server);
  url.pathname = `/${name}`;
  return url.href;
};

async function writeEnv(app: App, main: string | null, others: string[]): Promise<Env> {
  const path = join(app.dir, ".env.local");
  const inside = relative(projectRoot, app.dir);
  const mainPath = main && join(main, inside, ".env.local");
  const mainEnv = mainPath ? readEnvFile(mainPath) : {};
  const managed = [...PORT_KEYS, ...DATABASE_KEYS];

  let text: string;
  if (existsSync(path)) text = readFileSync(path, "utf8");
  else if (mainPath && existsSync(mainPath)) text = dropEnvKeys(readFileSync(mainPath, "utf8"), managed);
  else if (existsSync(join(app.dir, ".env.example")))
    text = readFileSync(join(app.dir, ".env.example"), "utf8");
  else text = "";

  // Someone may have copied the main checkout's file by hand. Do not keep its values.
  const copied = managed.filter((key) => mainEnv[key] !== undefined && readKey(text, key) === mainEnv[key]);
  text = dropEnvKeys(text, copied);

  const claimed = new Set(
    others
      .flatMap((root) => findApps(root))
      .concat(apps.filter((other) => other.dir !== app.dir))
      .flatMap((other) => {
        const env = readEnvFile(join(other.dir, ".env.local"));
        return PORT_KEYS.map((key) => Number(env[key])).filter(Boolean);
      }),
  );

  const values: Env = {};
  if (!readKey(text, "PORT")) values.PORT = String(await pickPort(app.config.port, claimed));
  claimed.add(Number(values.PORT ?? readKey(text, "PORT")));
  if (!readKey(text, "E2E_PORT")) values.E2E_PORT = String(await pickPort(app.config.port + 1, claimed));

  if (app.config.database) {
    const worktree = main ? projectRoot : null;
    const alone = apps.filter((other) => other.config.database).length === 1;
    const owner = alone ? projectName : `${projectName}_${basename(app.dir)}`;
    const dev = databaseUrl(databaseName(owner, "dev", worktree));
    const wanted: Env = {
      DATABASE_URL: dev,
      DATABASE_URL_UNPOOLED: dev,
      TEST_DATABASE_URL: databaseUrl(databaseName(owner, "test", worktree)),
      E2E_DATABASE_URL: databaseUrl(databaseName(owner, "e2e", worktree)),
    };
    for (const [key, value] of Object.entries(wanted)) if (!readKey(text, key)) values[key] = value;
    if (!readKey(text, "SESSION_SECRET")) values.SESSION_SECRET = randomBytes(32).toString("hex");
  }

  text = setEnvValues(text, values);
  writeEnvFile(path, text);
  return readEnvFile(path);
}

const readKey = (text: string, key: string) =>
  text
    .split("\n")
    .find((line) => line.startsWith(`${key}=`))
    ?.slice(key.length + 1)
    .trim() || undefined;

async function setup() {
  const { main, others, sharedDir } = findCheckouts();
  const envs = await withLock(sharedDir, async () => {
    const result: [App, Env][] = [];
    for (const app of apps) result.push([app, await writeEnv(app, main, others)]);
    return result;
  });

  for (const [app] of envs) {
    const scripts = JSON.parse(readFileSync(join(app.dir, "package.json"), "utf8")).scripts as Env;
    const run = (script: string) => execFileSync("pnpm", ["run", script], { cwd: app.dir, stdio: "inherit" });
    if (scripts["setup:app"]) run("setup:app");
    try {
      if (scripts["setup:browsers"]) run("setup:browsers");
    } catch {
      // Everything except the browser tests works without it.
      console.warn("Could not download the test browser. pnpm test:e2e will not run until you do.");
    }
  }

  // Browsers share cookies between ports on localhost, so each worktree gets its own host name.
  const host = main ? `${slug(basename(projectRoot)).replaceAll("_", "-")}.localhost` : "localhost";
  console.log("\nReady. Start with: pnpm dev");
  for (const [app, env] of envs)
    console.log(`  ${app.name}: ${app.config.open ?? `http://${host}:${env.PORT}`}`);
}

if (process.argv.includes("--needs-database")) process.exit(apps.some((app) => app.config.database) ? 0 : 1);
else if (process.argv.includes("--ping-database")) process.exit((await ping()) ? 0 : 1);
else await setup();
