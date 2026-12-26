import { execFileSync } from "node:child_process";

/** Creates or updates this checkout's test database before the database tests. */
export default function setup() {
  execFileSync("node", ["scripts/db.ts", "sync", "test"], { stdio: "inherit" });
}
