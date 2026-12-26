import type { ComponentProps } from "react";
import { ActionForm } from "./action-form.tsx";
import { plainButton } from "./ui.tsx";

export const DeleteButton = ({
  id,
  ...props
}: { id: string } & Pick<ComponentProps<typeof ActionForm>, "action" | "question">) => (
  <ActionForm {...props}>
    <input type="hidden" name="id" value={id} />
    <button className={plainButton}>Delete</button>
  </ActionForm>
);
