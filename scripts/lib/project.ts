import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

/** What each app's package.json says under "app". */
export type AppConfig = {
  port: number;
  database?: boolean;
  /** How to open the app, when it is not a page at an address. */
  open?: string;
};
export type App = { dir: string; name: string; config: AppConfig };

const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;

/** The project folder. Found from this file, because the git root can be a folder above it. */
export const projectRoot = realpathSync(resolve(import.meta.dirname, "../.."));
export const readProjectName = () => String(readJson(join(projectRoot, "package.json")).name);

/** One app in a plain project. Every folder in apps/ in a monorepo. */
export function findApps(root = projectRoot): App[] {
  const appsDir = join(root, "apps");
  const dirs = existsSync(appsDir)
    ? readdirSync(appsDir)
        .sort()
        .map((name) => join(appsDir, name))
    : [root];
  return dirs.flatMap((dir) => {
    if (!existsSync(join(dir, "package.json"))) return [];
    const pkg = readJson(join(dir, "package.json"));
    return pkg.app ? [{ dir, name: String(pkg.name), config: pkg.app as AppConfig }] : [];
  });
}

const git = (...args: string[]) =>
  execFileSync("git", args, {
    cwd: projectRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();

export type Checkouts = {
  /** Same project folder in the main checkout. Null when this is the main checkout. */
  main: string | null;
  /** Same project folder in every other checkout. */
  others: string[];
  /** A folder that all checkouts share. */
  sharedDir: string;
};

export function findCheckouts(): Checkouts {
  let list: string;
  try {
    list = git("worktree", "list", "--porcelain");
  } catch {
    // Not a git repo yet.
    return { main: null, others: [], sharedDir: join(projectRoot, "node_modules") };
  }
  const roots = list
    .split("\n")
    .filter((line) => line.startsWith("worktree "))
    .map((line) => line.slice("worktree ".length))
    .filter((path) => existsSync(path))
    .map((path) => realpathSync(path));
  const here = realpathSync(git("rev-parse", "--show-toplevel"));
  const inside = relative(here, projectRoot);
  // Git always lists the main checkout first.
  const main = roots[0] === undefined || roots[0] === here ? null : join(roots[0], inside);
  return {
    main,
    others: roots.filter((root) => root !== here).map((root) => join(root, inside)),
    sharedDir: resolve(projectRoot, git("rev-parse", "--git-common-dir")),
  };
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Two setups at the same moment would pick the same port. This lets one finish first. */
export async function withLock<T>(sharedDir: string, work: () => Promise<T>): Promise<T> {
  const lock = join(sharedDir, "app-setup.lock");
  const deadline = Date.now() + 60_000;
  for (;;) {
    try {
      mkdirSync(lock);
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const age = Date.now() - (statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
      if (age > 30_000) rmSync(lock, { recursive: true, force: true });
      else if (Date.now() > deadline) throw new Error(`Another setup holds ${lock}.`, { cause: error });
      else await sleep(100);
    }
  }
  try {
    return await work();
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
}
