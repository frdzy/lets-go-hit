import { answersFor, type Format, type Player } from "../../lib/places.ts";
import { answerSchedule } from "../server/schedules.functions.ts";
import { ActionForm } from "./action-form.tsx";
import { button, plainButton, SubmitButton } from "./ui.tsx";

/** The answers of a player with an account, one button for each. */
export const AnswerForm = ({ id, answers }: { id: string; answers: ReturnType<typeof answersFor> }) =>
  answers.map(({ answer, label }) => (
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
  ));

/** The same in the person's own row, on the page of a session. */
export function MyAnswer({
  id,
  format,
  players,
  mine,
}: {
  id: string;
  format: Format;
  players: Player[];
  mine: boolean;
}) {
  // The creator deletes the session in place of saying no.
  const answers = answersFor(format, players).filter(({ answer }) => !mine || answer === "confirmed");
  return (
    answers.length > 0 && (
      <div className="flex flex-wrap gap-2">
        <AnswerForm id={id} answers={answers} />
      </div>
    )
  );
}
