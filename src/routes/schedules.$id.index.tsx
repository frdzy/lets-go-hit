import { createFileRoute, Link } from "@tanstack/react-router";
import { answersFor } from "../../lib/places.ts";
import { ActionForm } from "../components/action-form.tsx";
import { useChanges } from "../components/changes.tsx";
import { Court } from "../components/court.tsx";
import { DeleteButton } from "../components/delete-button.tsx";
import { Players } from "../components/players.tsx";
import { Time } from "../components/time.tsx";
import { button, Details, Heading, link, nameOr, plainButton, SubmitButton } from "../components/ui.tsx";
import { answerSchedule, deleteSchedule, getSchedule } from "../server/schedules.functions.ts";

export const Route = createFileRoute("/schedules/$id/")({
  loader: ({ params }) => getSchedule({ data: params.id }),
  component: Schedule,
});

function Schedule() {
  const { withMyAnswer } = useChanges();
  const { id, reservation, format, players, mine, ...schedule } = withMyAnswer(Route.useLoaderData());
  // The creator deletes the schedule in place of saying no.
  const answers = answersFor(format, players).filter(({ answer }) => !mine || answer === "confirmed");
  return (
    <>
      <Heading title={<Time at={schedule.beginTimestamp} />} />
      <Court format={format} players={players} />
      {answers.length > 0 && (
        <div className="mb-8 flex flex-wrap gap-2">
          {answers.map(({ answer, label }) => (
            <ActionForm
              key={answer}
              action={answerSchedule}
              instant={{ kind: answer, id }}
              problem="Could not save your answer. Try again."
            >
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="answer" value={answer} />
              <SubmitButton className={answer === "confirmed" ? button : plainButton}>{label}</SubmitButton>
            </ActionForm>
          ))}
        </div>
      )}
      <Players scheduleId={id} format={format} players={players} mine={mine} />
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
          ["Created by", nameOr(schedule.createdBy)],
        ]}
      />
      {mine && (
        <div className="flex gap-4">
          <Link to="/schedules/$id/edit" params={{ id }} className={button}>
            Edit
          </Link>
          <DeleteButton id={id} name="this schedule" list="/" action={deleteSchedule} />
        </div>
      )}
    </>
  );
}
