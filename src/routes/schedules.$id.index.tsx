import { createFileRoute, Link } from "@tanstack/react-router";
import { answersFor } from "../../lib/places.ts";
import { AnswerForm } from "../components/answer-form.tsx";
import { useChanges } from "../components/changes.tsx";
import { CourtLine } from "../components/court-line.tsx";
import { Court } from "../components/court.tsx";
import { DeleteButton } from "../components/delete-button.tsx";
import { Players } from "../components/players.tsx";
import { Time } from "../components/time.tsx";
import { button, Details, Heading, link, nameOr } from "../components/ui.tsx";
import { deleteSchedule, getSchedule } from "../server/schedules.functions.ts";

export const Route = createFileRoute("/schedules/$id/")({
  loader: ({ params }) => getSchedule({ data: params.id }),
  component: Session,
});

function Session() {
  const { withMyAnswer } = useChanges();
  const {
    id,
    court,
    format,
    players,
    mine,
    captain,
    team,
    namesHidden,
    beginTimestamp,
    endTimestamp,
    createdBy,
    groupLink,
  } = withMyAnswer(Route.useLoaderData());
  // The creator deletes the session in place of saying no.
  const answers = answersFor(format, players).filter(({ answer }) => !mine || answer === "confirmed");
  const courtLine = <CourtLine court={court} begin={beginTimestamp} />;
  return (
    <>
      <Heading title={<Time at={beginTimestamp} until={endTimestamp} />} />
      <Court kind={court.kind} format={format} players={players} />
      {answers.length > 0 && (
        <div className="mb-8 flex flex-wrap gap-2">
          <AnswerForm id={id} answers={answers} />
        </div>
      )}
      <Players
        scheduleId={id}
        begin={beginTimestamp}
        court={court}
        format={format}
        players={players}
        mine={mine}
        captain={captain}
        namesHidden={namesHidden}
        groupLink={groupLink}
      />
      <Details
        rows={[
          [
            "Court",
            court.kind === "needed" ? (
              courtLine
            ) : (
              <Link to="/court-locations/$id" params={{ id: court.id }} className={link}>
                {courtLine}
              </Link>
            ),
          ],
          ["Team", team?.name],
          // Someone who sees no names gets the name of the team in its place.
          ["Created by", !namesHidden && nameOr(createdBy)],
        ]}
      />
      {mine && (
        <div className="flex gap-4">
          <Link to="/schedules/$id/edit" params={{ id }} className={button}>
            Edit
          </Link>
          <DeleteButton id={id} name="this session" list="/" action={deleteSchedule} />
        </div>
      )}
    </>
  );
}
