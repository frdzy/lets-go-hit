import { createFileRoute, Link } from "@tanstack/react-router";
import { ActionForm } from "../components/action-form.tsx";
import { useChanges } from "../components/changes.tsx";
import { DeleteButton } from "../components/delete-button.tsx";
import { Time } from "../components/time.tsx";
import { button, Details, Heading, link, nameOr, SubmitButton } from "../components/ui.tsx";
import { confirmSchedule, deleteSchedule, getSchedule } from "../server/schedules.functions.ts";

export const Route = createFileRoute("/schedules/$id/")({
  loader: ({ params }) => getSchedule({ data: params.id }),
  component: Schedule,
});

function Schedule() {
  const { id, reservation, ...schedule } = Route.useLoaderData();
  const { shows } = useChanges();
  const players = schedule.players.map((player) => ({
    ...player,
    confirmed: player.confirmed || (player.me && shows("confirmed", id)),
  }));
  return (
    <>
      <Heading title={<Time at={schedule.beginTimestamp} />} />
      <Details
        rows={[
          [
            "Reservation",
            reservation && (
              <Link to="/reservations/$id" params={{ id: reservation.id }} className={link}>
                {reservation.court}, <Time at={reservation.beginTimestamp} />
              </Link>
            ),
          ],
          [
            "Players",
            <ul key="players">
              {players.map(({ id, name, me, confirmed }) => (
                <li key={id}>
                  {nameOr(name)}
                  {me && " (you)"}: {confirmed ? "confirmed" : "invited"}
                </li>
              ))}
            </ul>,
          ],
          ["Created by", nameOr(schedule.createdBy)],
        ]}
      />
      <div className="flex gap-4">
        {players.some(({ me, confirmed }) => me && !confirmed) && (
          <ActionForm
            action={confirmSchedule}
            instant={{ kind: "confirmed", id }}
            problem="Could not confirm. Try again."
          >
            <input type="hidden" name="id" value={id} />
            <SubmitButton>Confirm</SubmitButton>
          </ActionForm>
        )}
        {schedule.mine && (
          <>
            <Link to="/schedules/$id/edit" params={{ id }} className={button}>
              Edit
            </Link>
            <DeleteButton id={id} name="this schedule" list="/" action={deleteSchedule} />
          </>
        )}
      </div>
    </>
  );
}
