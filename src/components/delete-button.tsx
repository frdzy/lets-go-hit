import type { ComponentProps } from "react";
import { ActionForm } from "./action-form.tsx";
import { plainButton, SubmitButton } from "./ui.tsx";

type Props = {
  id: string;
  /** What the messages call it, such as "this schedule". */
  name: string;
  /** The list that it is in. It opens at once, without the deleted record. */
  list: NonNullable<ComponentProps<typeof ActionForm>["instant"]>["to"];
  action: ComponentProps<typeof ActionForm>["action"];
};

export const DeleteButton = ({ id, name, list, action }: Props) => (
  <ActionForm
    action={action}
    question={`Delete ${name}?`}
    problem={`Could not delete ${name}. Try again.`}
    instant={{ kind: "deleted", id, to: list }}
  >
    <input type="hidden" name="id" value={id} />
    <SubmitButton className={plainButton}>Delete</SubmitButton>
  </ActionForm>
);
