import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { loadEnv } from "./lib/load-env.ts";

loadEnv();
// Fail when the port is taken. A silent move to the next port would test the wrong checkout.
const port = Number(process.env.PORT ?? 3000);
const server = { port, strictPort: true };

export default defineConfig({
  server,
  preview: server,
  plugins: [
    cloudflare({
      viteEnvironment: { name: "ssr" },
      // Every checkout would open its debugger on 9229, and the second one to start would stop.
      inspectorPort: port + 10_000,
    }),
    tailwindcss(),
    tanstackStart(),
    react(),
  ],
});
