/** The same address without www, or null when it has none. */
export function withoutWww(address: string): string | null {
  const url = new URL(address);
  if (!url.hostname.startsWith("www.")) return null;
  url.hostname = url.hostname.slice("www.".length);
  return url.href;
}
