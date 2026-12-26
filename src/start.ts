import { isNotFound, isRedirect } from "@tanstack/react-router";
import { createCsrfMiddleware, createMiddleware, createStart } from "@tanstack/react-start";
import { log, withRequest } from "../lib/log.ts";
import { withoutWww } from "../lib/without-www.ts";

/** Every event of one request has the same ID. Cloudflare's own logs have it too, as the ray ID. */
const nameRequest = createMiddleware().server(({ next, request }) =>
  withRequest(request.headers.get("cf-ray") ?? crypto.randomUUID(), () => next()),
);

/** One address for everyone. A person signed in at the other one would look signed out here. */
const noWww = createMiddleware().server(({ next, request }) => {
  const address = withoutWww(request.url);
  return address ? new Response(null, { status: 301, headers: { location: address } }) : next();
});

/** Refuses a call to a server function that comes from another site. */
const sameSiteOnly = createCsrfMiddleware({ filter: (ctx) => ctx.handlerType === "serverFn" });

/**
 * TanStack Start sends the message of an error to the browser. A database error can hold
 * a query and a person's data, so log it here and send a plain one.
 */
const hideErrors = createMiddleware({ type: "function" }).server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error instanceof Response || isRedirect(error) || isNotFound(error)) throw error;
    log.error("server_function.failed", error);
    // eslint-disable-next-line preserve-caught-error -- The cause would go to the browser too.
    throw new Error("Something went wrong.");
  }
});

export const startInstance = createStart(() => ({
  requestMiddleware: [nameRequest, noWww, sameSiteOnly],
  functionMiddleware: [hideErrors],
}));
