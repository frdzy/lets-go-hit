import { createFileRoute } from "@tanstack/react-router";
import { TeamForm } from "../components/team-form.tsx";
import { Heading } from "../components/ui.tsx";
import { getTeams } from "../server/teams.functions.ts";

export const Route = createFileRoute("/teams/new")({
  // Sends a visitor to the sign-in page.
  loader: () => getTeams().then(() => null),
  component: () => (
    <>
      <Heading title="New team" />
      <TeamForm />
    </>
  ),
});
