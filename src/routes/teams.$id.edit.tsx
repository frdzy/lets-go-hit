import { createFileRoute, notFound } from "@tanstack/react-router";
import { TeamForm } from "../components/team-form.tsx";
import { Heading } from "../components/ui.tsx";
import { getTeam } from "../server/teams.functions.ts";

export const Route = createFileRoute("/teams/$id/edit")({
  loader: {
    // A field keeps the value that it starts with, so never start with old data.
    staleReloadMode: "blocking",
    handler: async ({ params }) => {
      const team = await getTeam({ data: params.id });
      if (!team.mine) throw notFound();
      return { id: team.id, name: team.name };
    },
  },
  component: function EditTeam() {
    return (
      <>
        <Heading title="Edit team" />
        <TeamForm team={Route.useLoaderData()} />
      </>
    );
  },
});
