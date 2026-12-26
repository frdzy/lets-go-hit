import { createFileRoute } from "@tanstack/react-router";
import { withAuth } from "../../lib/auth.ts";
import { isOpenPath } from "../../lib/create-auth.ts";

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      POST: ({ request }) =>
        isOpenPath(new URL(request.url).pathname)
          ? withAuth((auth) => auth.handler(request))
          : new Response("Not found", { status: 404 }),
    },
  },
});
