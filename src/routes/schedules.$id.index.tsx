import { createFileRoute, Link } from "@tanstack/react-router";
import { ActionForm } from "../components/action-form.tsx";
import { DeleteButton } from "../components/delete-button.tsx";
import { Time } from "../components/time.tsx";
import { button, Details, Heading, link, nameOr } from "../components/ui.tsx";
import { confirmSchedule, deleteSchedule, getSchedule } from "../server/schedules.functions.ts";

export const Route = createFileRoute("/schedules/$id/")({
  loader: ({ params }) => getSchedule({ data: params.id }),
  component: Schedule,
});

function Schedule() {
  const { id, reservation, players, ...schedule } = Route.useLoaderData();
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
          <ActionForm action={confirmSchedule}>
            <input type="hidden" name="id" value={id} />
            <button className={button}>Confirm</button>
          </ActionForm>
        )}
        {schedule.mine && (
          <>
            <Link to="/schedules/$id/edit" params={{ id }} className={button}>
              Edit
            </Link>
            <DeleteButton id={id} action={deleteSchedule} question="Delete this schedule?" />
          </>
        )}
      </div>
    </>
  );
}
