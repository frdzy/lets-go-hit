/**
 * For a test of WhatsApp on your own machine. Meta must reach the app from the internet, through a
 * tunnel. This lets only Meta's one address through it, not the rest of the local app.
 */
import { createServer, request } from "node:http";
import { loadEnv } from "../lib/load-env.ts";

loadEnv();
const port = Number(process.env.PORT ?? 3000);
// Far from the ports that setup gives to other checkouts.
const door = port + 30_000;

createServer((incoming, answer) => {
  if (incoming.url?.split("?")[0] !== "/api/whatsapp") {
    answer.writeHead(404).end();
    return;
  }
  const { method, url: path, headers } = incoming;
  const inside = request(
    { host: "localhost", port, method, path, headers: { ...headers, host: `localhost:${port}` } },
    (response) => {
      answer.writeHead(response.statusCode ?? 502, response.headers);
      response.pipe(answer);
    },
  );
  inside.on("error", () => {
    console.log("The app does not answer. Is `pnpm dev` on?");
    answer.writeHead(502).end();
  });
  incoming.pipe(inside);
}).listen(door, "127.0.0.1", () => console.log(`Now run: cloudflared tunnel --url http://127.0.0.1:${door}`));
