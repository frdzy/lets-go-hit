import { createRootRoute, HeadContent, Link, Outlet, Scripts } from "@tanstack/react-router";
import { ChangesProvider } from "../components/changes.tsx";
import { Logo, Menu, NewSession, SideBar } from "../components/main-nav.tsx";
import { plainButton } from "../components/ui.tsx";
import { getMe } from "../server/account.functions.ts";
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
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <ChangesProvider>
          {/*
           * The page of a session marks itself. It has a way back in place of the bar at the top, and its own
           * frame, because its lines go from side to side.
           */}
          <div className={`group ${me ? "lg:pl-56" : ""}`}>
            {me && <SideBar />}
            <header
              // Not in place on a low screen, such as a phone on its side: the page needs the room.
              className={`top-0 z-2 bg-white group-has-[[data-session]]:hidden tall:sticky dark:bg-neutral-950 ${
                me ? "lg:hidden" : ""
              }`}
            >
              <div className="mx-auto flex h-18 max-w-2xl items-center justify-between gap-2 px-4">
                <Logo />
                {me ? (
                  <div className="flex items-center gap-2">
                    <NewSession />
                    <Menu />
                  </div>
                ) : (
                  <Link to="/login" className={plainButton}>
                    Sign in
                  </Link>
                )}
              </div>
            </header>
            <main className="mx-auto max-w-2xl px-4 py-8 group-has-[[data-session]]:max-w-none group-has-[[data-session]]:p-0">
              <Outlet />
            </main>
          </div>
        </ChangesProvider>
        <Scripts />
      </body>
    </html>
  );
}
