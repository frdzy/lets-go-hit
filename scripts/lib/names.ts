import { createHash } from "node:crypto";

/** Postgres cuts names after 63 bytes, so longer names must be shortened here. */
const MAX_LENGTH = 63;

const hash = (text: string, length: number) =>
  createHash("sha256").update(text).digest("hex").slice(0, length);

export const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

/**
 * `my_app_dev` in the main checkout, `my_app_dev_guest_import_1a2b` in a worktree.
 * The last part comes from the full path, so two worktrees with the same folder
 * name never share a database.
 */
export function databaseName(
  project: string,
  kind: "dev" | "test" | "e2e",
  worktreePath: string | null,
): string {
  const base = `${slug(project) || "app"}_${kind}`;
  if (worktreePath === null) return base.slice(0, MAX_LENGTH);
  const folder = slug(worktreePath.split(/[\\/]/).filter(Boolean).at(-1) ?? "");
  const id = hash(worktreePath, 4);
  const full = `${base}_${folder}_${id}`;
  if (full.length <= MAX_LENGTH) return full;
  const room = MAX_LENGTH - `_${kind}__${id}`.length;
  const projectPart = slug(project).slice(0, Math.floor(room / 2));
  const folderPart = folder.slice(0, room - projectPart.length);
  return `${projectPart}_${kind}_${folderPart}_${id}`;
}
