import { createFileRoute, redirect } from "@tanstack/react-router";

/** An address from before the calendar. Its reservations are there now, each with its session. */
export const Route = createFileRoute("/reservations")({
  beforeLoad: () => {
    throw redirect({ to: "/" });
  },
});
