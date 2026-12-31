import { createFileRoute } from "@tanstack/react-router";
import { checkWebhook, receiveWebhook } from "../server/whatsapp-webhook.server.ts";

/** Meta calls this address with each message that people send to the app's number. */
export const Route = createFileRoute("/api/whatsapp")({
  server: {
    handlers: {
      GET: ({ request }) => checkWebhook(request),
      POST: ({ request }) => receiveWebhook(request),
    },
  },
});
