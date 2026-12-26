import { createFileRoute, redirect } from "@tanstack/react-router";

/** The old app also had addresses that end with the court's name. */
export const Route = createFileRoute("/court-locations/$id/$name")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/court-locations/$id", params: { id: params.id } });
  },
});
