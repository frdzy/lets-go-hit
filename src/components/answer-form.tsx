import type { answersFor } from "../../lib/places.ts";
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
