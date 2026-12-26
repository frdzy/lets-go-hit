/** True for localhost and names such as my-worktree.localhost, with or without a port. */
export function isLocalHost(host: string | null): boolean {
  const name = (host ?? "").toLowerCase().replace(/:\d+$/, "");
  return name === "localhost" || name === "127.0.0.1" || name.endsWith(".localhost");
}
