import { createFileRoute, Link } from "@tanstack/react-router";
import { ActionForm } from "../components/action-form.tsx";
import { Time } from "../components/time.tsx";
import { button, Heading, link, List, nameOr, plainButton, SubmitButton } from "../components/ui.tsx";
import { phoneText } from "../../lib/phone.ts";
import { AddPhone } from "../components/team-form.tsx";
import { getTeam, removeMember, removePhone } from "../server/teams.functions.ts";

export const Route = createFileRoute("/teams/$id/")({
  loader: ({ params }) => getTeam({ data: params.id }),
  component: Team,
});

function Team() {
  const { id: teamId, name, mine, members, phones, waiting, whatsapp } = Route.useLoaderData();
  return (
    <>
      <Heading title={name}>
        <Link to="/schedules/new" search={{ team: teamId }} className={button}>
          New team session
        </Link>
      </Heading>
      {waiting.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-2 font-medium">New guests</h2>
          <List>
            {waiting.map(({ scheduleId, beginTimestamp, names }) => (
              <li key={scheduleId} className="py-3 break-words">
                <Link to="/schedules/$id" params={{ id: scheduleId }} className={`${link} font-medium`}>
                  <Time at={beginTimestamp} />
                </Link>
                <div>{names.map(nameOr).join(", ")}</div>
              </li>
            ))}
          </List>
        </section>
      )}
      <section className="mb-8">
        <h2 className="mb-2 font-medium">Members</h2>
        <List>
          {members.map(({ id, name, captain }) => (
            <li key={id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <div className="min-w-0 flex-1 basis-40 break-words">
                {nameOr(name)}
                {captain && ", captain"}
              </div>
              {mine && !captain && (
                <ActionForm
                  action={removeMember}
                  question={`Remove ${nameOr(name)} from the team?`}
                  problem={`Could not remove ${nameOr(name)}. Try again.`}
                >
                  <input type="hidden" name="teamId" value={teamId} />
                  <input type="hidden" name="id" value={id} />
                  <SubmitButton className={plainButton}>Remove</SubmitButton>
                </ActionForm>
              )}
            </li>
          ))}
          {phones.map(({ id, name, phone }) => (
            <li key={id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <div className="min-w-0 flex-1 basis-40 break-words">
                {nameOr(name)}, on WhatsApp
                {phone && <div>{phoneText(phone)}</div>}
              </div>
              {mine && (
                <ActionForm
                  action={removePhone}
                  question={`Remove ${nameOr(name)} from the team?`}
                  problem={`Could not remove ${nameOr(name)}. Try again.`}
                >
                  <input type="hidden" name="teamId" value={teamId} />
                  <input type="hidden" name="id" value={id} />
                  <SubmitButton className={plainButton}>Remove</SubmitButton>
                </ActionForm>
              )}
            </li>
          ))}
        </List>
        {mine && whatsapp && <AddPhone teamId={teamId} />}
        {mine && members.length + phones.length === 1 && (
          <p className="mt-4">
            Make a session for this team and share its link. Then add the people who join to the team.
          </p>
        )}
      </section>
      {mine && (
        <Link to="/teams/$id/edit" params={{ id: teamId }} className={plainButton}>
          Edit
        </Link>
      )}
    </>
  );
}
