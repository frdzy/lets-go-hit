import { createRouter } from "@tanstack/react-router";
import { Loading } from "./components/ui.tsx";
import { routeTree } from "./routeTree.gen.ts";

export function getRouter() {
  return createRouter({
    routeTree,
    scrollRestoration: true,
    // Starts to load a page when the person points at its link or touches it.
    defaultPreload: "intent",
    // A fast answer shows no spinner. A slow one shows it soon, and long enough to see.
    defaultPendingComponent: Loading,
    defaultPendingMs: 200,
    defaultPendingMinMs: 300,
    defaultErrorComponent: () => <Problem title="Something went wrong" />,
    defaultNotFoundComponent: () => <Problem title="Page not found" />,
  });
}

function Problem({ title }: { title: string }) {
  return (
    <>
      <h1 className="mb-8 text-2xl font-semibold">{title}</h1>
      {/* A plain link, because it loads everything again. */}
      <a href="/" className="underline underline-offset-4">
        Go to the start
      </a>
    </>
  );
}
