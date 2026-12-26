import { createRootRoute, HeadContent, Link, Outlet, Scripts, useLocation } from "@tanstack/react-router";
import { ActionForm } from "../components/action-form.tsx";
import { ChangesProvider } from "../components/changes.tsx";
import { button, plainButton, SubmitButton, tab } from "../components/ui.tsx";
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

function Root() {
  const me = Route.useLoaderData();
  // The list of schedules is the start page, so the address of one schedule does not begin with it.
  const inSchedules = useLocation({ select: ({ pathname }) => pathname.startsWith("/schedules/") });
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <ChangesProvider>
          <div className="mx-auto max-w-2xl px-4">
            <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4">
              <Link to="/" className="text-lg font-semibold">
                Let’s Go Play 🎾
              </Link>
              {me ? (
                <div className="flex min-w-0 items-center gap-2">
                  <Link to="/account" className={`${tab} min-w-0 truncate`}>
                    {me.name || me.email}
                  </Link>
                  <ActionForm action={signOut} problem="Could not sign out. Try again." reload>
                    <SubmitButton className={`${plainButton} whitespace-nowrap`}>Sign out</SubmitButton>
                  </ActionForm>
                </div>
              ) : (
                <Link to="/login" className={button}>
                  Sign in
                </Link>
              )}
            </header>
            {me && (
              <nav className="flex flex-wrap gap-1 border-b border-current/15 pb-3">
                <Link
                  to="/"
                  activeOptions={{ exact: true, includeSearch: false }}
                  aria-current={inSchedules ? "page" : undefined}
                  className={tab}
                >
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
        </ChangesProvider>
        <Scripts />
      </body>
    </html>
  );
}
