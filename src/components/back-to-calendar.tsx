import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { button } from "./ui.tsx";

/** Shows a button once these weeks are out of sight above, which brings them back. */
export function BackToCalendar({ children }: { children: ReactNode }) {
  const weeks = useRef<HTMLDivElement>(null);
  const [away, setAway] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const last = entries.at(-1);
        if (last) setAway(!last.isIntersecting && last.boundingClientRect.top < 0);
      },
      // What is under the bar at the top is out of sight too.
      { rootMargin: "-72px 0px 0px" },
    );
    if (weeks.current) observer.observe(weeks.current);
    return () => observer.disconnect();
  }, []);

  function goBack() {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: still ? "auto" : "smooth" });
    // Forgets the day that the person chose, so that a second press on it leads there again.
    if (window.location.hash) void navigate({ to: "/", replace: true, resetScroll: false });
  }

  return (
    <>
      <div ref={weeks}>{children}</div>
      {away && (
        <button
          type="button"
          onClick={goBack}
          className={`${button} fixed inset-x-0 bottom-5 z-1 mx-auto w-fit shadow-lg lg:left-56`}
        >
          <span className="flex items-center gap-2">
            <svg aria-hidden viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor">
              <path
                d="M8 13V3M3.5 7.5 8 3l4.5 4.5"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            Calendar
          </span>
        </button>
      )}
    </>
  );
}
