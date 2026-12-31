import { Link, useLocation } from "@tanstack/react-router";
import type { ComponentProps } from "react";
import { signOut } from "../server/account.functions.ts";
import { ActionForm } from "./action-form.tsx";
import { button, SubmitButton, tab } from "./ui.tsx";

const item = `${tab} block`;

/** All pages, in the bar on the left and in the menu. */
function MainNav(props: ComponentProps<"nav">) {
  // The calendar is the start page, so the address of one session does not begin with it.
  const inCalendar = useLocation({ select: ({ pathname }) => pathname.startsWith("/schedules/") });
  return (
    <nav aria-label="Main" {...props}>
      <Link
        to="/"
        search={{ type: undefined }}
        activeOptions={{ exact: true }}
        aria-current={inCalendar ? "page" : undefined}
        className={item}
      >
        Calendar
      </Link>
      <Link to="/" search={{ type: "myPast" }} activeOptions={{ exact: true }} className={item}>
        Past sessions
      </Link>
      <Link to="/teams" className={item}>
        Teams
      </Link>
      <Link to="/court-locations" className={item}>
        Courts
      </Link>
      <div className="mt-auto pt-2">
        <div className="border-t border-current/15 pt-2">
          <Link to="/account" className={item}>
            Your account
          </Link>
          <ActionForm action={signOut} problem="Could not sign out. Try again." reload>
            <SubmitButton className={`${tab} w-full text-left`}>Sign out</SubmitButton>
          </ActionForm>
        </div>
      </div>
    </nav>
  );
}

export const Logo = ({ className = "" }: { className?: string }) => (
  <Link to="/" className={`flex shrink-0 items-center gap-2 text-lg font-semibold ${className}`}>
    <img src="/logo.svg" alt="" className="size-8" />
    {/* A very narrow phone has room for the picture only. */}
    <span className="max-[22rem]:sr-only">Got a Court</span>
  </Link>
);

export const NewSession = ({ className = "" }: { className?: string }) => (
  <Link to="/schedules/new" className={`${button} whitespace-nowrap ${className}`}>
    New session
  </Link>
);

/** On a large screen, in place of the bar at the top. The frame in __root.tsx leaves room for it. */
export const SideBar = () => (
  <div className="fixed inset-y-0 left-0 hidden w-56 flex-col overflow-y-auto border-r border-current/15 px-3 py-5 lg:flex">
    <Logo className="px-2" />
    <NewSession className="mt-5 mb-3 text-center" />
    <MainNav className="flex flex-1 flex-col gap-0.5" />
  </div>
);

/** The browser opens and closes it: a press next to it or the Escape key closes it too. */
export const Menu = () => (
  <div className="group/menu">
    <button
      type="button"
      popoverTarget="menu"
      aria-label="Menu"
      className="-mr-2.5 grid size-11 place-items-center rounded-md hover:bg-current/5 active:opacity-75"
    >
      <svg aria-hidden viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor">
        <g strokeWidth="2" strokeLinecap="round">
          <path d="M4 7h16M4 12h16M4 17h16" className="group-has-[:popover-open]/menu:hidden" />
          <path d="M6 6l12 12M18 6L6 18" className="hidden group-has-[:popover-open]/menu:block" />
        </g>
      </svg>
    </button>
    <MainNav
      id="menu"
      popover="auto"
      onClick={({ currentTarget, target }) => {
        if (target instanceof Element && target.closest("a")) currentTarget.hidePopover();
      }}
      // No `display` here: the browser hides it with that until it opens.
      className="fixed inset-x-0 top-18 bottom-auto w-full border-y border-current/15 bg-white p-2 text-neutral-950 shadow-lg sm:right-[max(1rem,calc(50vw-20rem))] sm:left-auto sm:w-64 sm:rounded-lg sm:border dark:bg-neutral-950 dark:text-neutral-50"
    />
  </div>
);
