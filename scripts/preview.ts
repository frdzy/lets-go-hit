/**
 * Runs in Cloudflare Workers Builds, for each push. A push to main also deploys the live app before
 * the cleanup, see production:deploy in package.json.
 *
 *   deploy    make the branch's own database ready, then deploy its preview
 *   cleanup   for main: delete the databases of branches that are gone
 *
 * The build's settings in Cloudflare hold the PREVIEW_ values. They are not the live ones.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  addSampleData,
  deleteOldPreviews,
  pooled,
  preparePreview,
  previewDatabase,
} from "./lib/preview-databases.ts";

const REPOSITORY = "https://github.com/frdzy/lets-go-hit.git";
const root = join(import.meta.dirname, "..");

function setting(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing. Add it to the build's settings in Cloudflare.`);
  return value;
}

async function deploy() {
  const branch = setting("WORKERS_CI_BRANCH");
  if (branch === "main") throw new Error("main has no preview. Its command is: pnpm production:deploy");
  const secrets = {
    SESSION_SECRET: setting("PREVIEW_SESSION_SECRET"),
    RESEND_API_KEY: setting("PREVIEW_RESEND_API_KEY"),
  };
  const name = previewDatabase(branch);
  const { url, isNew } = await preparePreview(setting("PREVIEW_DATABASE_URL"), name, join(root, "drizzle"));
  if (process.env.PREVIEW_EMAIL) await addSampleData(url, process.env.PREVIEW_EMAIL);
  console.log(`${isNew ? "New database" : "Database"} ready: ${name}`);

  // JSON, because in the .env format the values of the shell win over the file.
  const folder = mkdtempSync(join(tmpdir(), "preview-"));
  const file = join(folder, "secrets.json");
  try {
    writeFileSync(file, JSON.stringify({ DATABASE_URL: pooled(url), ...secrets }), { mode: 0o600 });
    execFileSync(
      "pnpm",
      ["exec", "cf", "previews", "deploy", "--preview-name", branch, "--secrets-file", file],
      {
        cwd: root,
        stdio: "inherit",
        env: { ...process.env, DEV_SIGN_IN: "false" },
      },
    );
  } finally {
    rmSync(folder, { recursive: true });
  }
}

async function cleanup() {
  const heads = execFileSync("git", ["ls-remote", "--heads", REPOSITORY], {
    encoding: "utf8",
    timeout: 60_000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
  });
  const branches = heads.split("\n").flatMap((line) => line.split("\trefs/heads/")[1] ?? []);
  const { deleted, left } = await deleteOldPreviews(setting("PREVIEW_DATABASE_URL"), branches);
  console.log(deleted.length ? `Deleted: ${deleted.join(", ")}` : "Deleted no old databases.");
  if (left.length) console.log(`Still in use, so the next deploy tries again: ${left.join(", ")}`);
}

const command = process.argv[2];
if (command === "deploy") await deploy();
else if (command === "cleanup") await cleanup();
else throw new Error("Use one of: deploy, cleanup.");
