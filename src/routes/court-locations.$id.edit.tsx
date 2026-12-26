import { createFileRoute, notFound } from "@tanstack/react-router";
import { CourtForm } from "../components/court-form.tsx";
import { Heading } from "../components/ui.tsx";
import { getCourt } from "../server/courts.functions.ts";

export const Route = createFileRoute("/court-locations/$id/edit")({
  loader: {
    // A field keeps the value that it starts with, so never start with old data.
    staleReloadMode: "blocking",
    handler: async ({ params }) => {
      const court = await getCourt({ data: params.id });
      if (!court.mine) throw notFound();
      return court;
    },
  },
  component: function EditCourt() {
    return (
      <>
        <Heading title="Edit court" />
        <CourtForm court={Route.useLoaderData()} />
      </>
    );
  },
});
