import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { button, Heading, link, List, Loading } from "../components/ui.tsx";
import { getTeams } from "../server/teams.functions.ts";

export const Route = createFileRoute("/teams/")({
  loader: () => getTeams(),
  component: Teams,
  pendingComponent: () => (
    <Page>
      <Loading />
    </Page>
  ),
});

const Page = ({ children }: { children: ReactNode }) => (
  <>
    <Heading title="Teams">
      <Link to="/teams/new" className={button}>
        New team
      </Link>
    </Heading>
    {children}
  </>
);

function Teams() {
  const teams = Route.useLoaderData();
  return (
    <Page>
      {teams.length === 0 ? (
        <p>No teams yet</p>
      ) : (
        <List>
          {teams.map((team) => (
            <li key={team.id} className="py-3 break-words">
              <Link to="/teams/$id" params={{ id: team.id }} className={`${link} font-medium`}>
                {team.name}
              </Link>
              {team.mine && <div>You’re the captain</div>}
            </li>
          ))}
        </List>
      )}
    </Page>
  );
}
