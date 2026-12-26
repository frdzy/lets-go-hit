import { createFileRoute, redirect } from "@tanstack/react-router";

/** An address of the old app. Everyone now signs in with a code. */
export const Route = createFileRoute("/forgot-password")({
  beforeLoad: () => {
    throw redirect({ to: "/login" });
  },
});
