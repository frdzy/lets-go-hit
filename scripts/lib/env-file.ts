import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";

export type Env = Record<string, string>;

export const readEnvFile = (path: string): Env =>
  existsSync(path) ? (parseEnv(readFileSync(path, "utf8")) as Env) : {};

/** Sets values in the text of an env file. Keeps comments, order and all other lines. */
export function setEnvValues(text: string, values: Env): string {
  const lines = text === "" ? [] : text.replace(/\n$/, "").split("\n");
  for (const [key, value] of Object.entries(values)) {
    const line = `${key}=${value}`;
    const index = lines.findIndex((l) => l.startsWith(`${key}=`));
    if (index === -1) lines.push(line);
    else lines[index] = line;
  }
  return `${lines.join("\n")}\n`;
}

/** Removes keys, so that a copied file cannot point at another checkout. */
export const dropEnvKeys = (text: string, keys: string[]) =>
  text
    .split("\n")
    .filter((line) => !keys.some((key) => line.startsWith(`${key}=`)))
    .join("\n");

/** The file can hold secrets, so only its owner may read it. */
export function writeEnvFile(path: string, text: string) {
  if (existsSync(path) && readFileSync(path, "utf8") === text) return;
  writeFileSync(path, text, { mode: 0o600 });
}
