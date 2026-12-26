import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen.ts";

export function getRouter() {
  return createRouter({
    routeTree,
    scrollRestoration: true,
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
