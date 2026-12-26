import { createRootRoute, HeadContent, Link, Outlet, Scripts } from "@tanstack/react-router";
import { ActionForm } from "../components/action-form.tsx";
import { button, link } from "../components/ui.tsx";
import { getMe, signOut } from "../server/account.functions.ts";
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
      { rel: "icon", href: "/favicon.png", sizes: "32x32" },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml", sizes: "any" },
    ],
  }),
  // Each visitor sees their own pages, so never cache one.
  headers: () => ({ "Cache-Control": "private, no-store" }),
  loader: () => getMe(),
  // Loaded again after each form, and by a full page load after sign-in.
  staleTime: Infinity,
  component: Root,
});

const tab = "underline-offset-8 aria-[current=page]:underline";

function Root() {
  const me = Route.useLoaderData();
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
            {me ? (
              <div className="flex min-w-0 items-center gap-4">
                <Link to="/account" className="min-w-0 truncate">
                  {me.name || me.email}
                </Link>
                <ActionForm action={signOut}>
                  <button className={`${link} whitespace-nowrap`}>Sign out</button>
                </ActionForm>
              </div>
            ) : (
              <Link to="/login" className={button}>
                Sign in
              </Link>
            )}
          </header>
          {me && (
            <nav className="flex gap-6 border-b border-current/15 pb-4 font-medium">
              <Link to="/" activeOptions={{ exact: true, includeSearch: false }} className={tab}>
                Schedules
              </Link>
              <Link to="/reservations" className={tab}>
                Reservations
              </Link>
              <Link to="/court-locations" className={tab}>
                Courts
              </Link>
            </nav>
          )}
          <main className="py-8">
            <Outlet />
          </main>
        </div>
        <Scripts />
      </body>
    </html>
  );
}
