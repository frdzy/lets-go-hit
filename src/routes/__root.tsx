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
      { title: "Got a Court" },
    ],
    links: [
      { rel: "stylesheet", href: styles },
      { rel: "icon", href: "/logo.png", sizes: "32x32" },
      { rel: "icon", href: "/logo.svg", type: "image/svg+xml", sizes: "any" },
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
  // The calendar is the start page, so the address of one session does not begin with it.
  const inCalendar = useLocation({ select: ({ pathname }) => pathname.startsWith("/schedules/") });
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <ChangesProvider>
          {/*
           * Two pages mark themselves. The calendar pins the header. The page of a session has a way back in
           * place of the header, and its own frame, because its lines go from side to side.
           */}
          <div className="group mx-auto max-w-2xl px-4 has-[[data-session]]:max-w-none has-[[data-session]]:px-0">
            <header
              // The look of `pinned` in ui.tsx, only on the calendar
              className="top-0 z-1 flex h-18 items-center justify-between gap-x-6 bg-white group-has-[[data-calendar]]:tall:sticky group-has-[[data-session]]:hidden dark:bg-neutral-950"
            >
              <Link to="/" className="flex shrink-0 items-center gap-2 text-lg font-semibold">
                <img src="/logo.svg" alt="" className="size-8" />
                Got a Court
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
              <nav className="flex flex-wrap gap-1 border-b border-current/15 pb-3 group-has-[[data-session]]:hidden">
                <Link
                  to="/"
                  activeOptions={{ exact: true, includeSearch: false }}
                  aria-current={inCalendar ? "page" : undefined}
                  className={tab}
                >
                  Calendar
                </Link>
                <Link to="/court-locations" className={tab}>
                  Courts
                </Link>
                <Link to="/teams" className={tab}>
                  Teams
                </Link>
              </nav>
            )}
            <main className="py-8 group-has-[[data-session]]:py-0">
              <Outlet />
            </main>
          </div>
        </ChangesProvider>
        <Scripts />
      </body>
    </html>
  );
}
