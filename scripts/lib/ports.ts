import { createServer } from "node:net";

/** True when nothing on this machine listens on the port. */
export async function isPortFree(port: number): Promise<boolean> {
  const tryHost = (host: string) =>
    new Promise<boolean>((resolve) => {
      const server = createServer();
      server.once("error", (error: NodeJS.ErrnoException) =>
        // A machine without IPv6 is not a sign that the port is taken.
        resolve(error.code === "EADDRNOTAVAIL" || error.code === "EAFNOSUPPORT"),
      );
      server.listen({ port, host, exclusive: true }, () => server.close(() => resolve(true)));
    });
  return (await tryHost("127.0.0.1")) && (await tryHost("::1"));
}

/** The first port from `start` that no other checkout has claimed and nothing uses. */
export async function pickPort(
  start: number,
  claimed: ReadonlySet<number>,
  isFree: (port: number) => Promise<boolean> = isPortFree,
): Promise<number> {
  for (let port = start; port < start + 1000; port += 1) {
    if (!claimed.has(port) && (await isFree(port))) return port;
  }
  throw new Error(`No free port from ${start} to ${start + 999}.`);
}
