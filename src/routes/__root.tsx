import { createRootRoute, HeadContent, Link, Outlet, Scripts } from "@tanstack/react-router";
import styles from "../styles.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Let’s Go Play Tennis" },
    ],
    links: [
      { rel: "stylesheet", href: styles },
      { rel: "icon", href: "/favicon.png" },
    ],
  }),
  component: Root,
});

function Root() {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <div className="mx-auto max-w-2xl px-4">
          <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4">
            <Link to="/" className="text-lg font-semibold">
              Let’s Go Play 🎾
            </Link>
          </header>
          <main className="py-8">
            <Outlet />
          </main>
        </div>
        <Scripts />
      </body>
    </html>
  );
}
