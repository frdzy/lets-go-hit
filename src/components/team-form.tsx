import { useState } from "react";
import { addPhone, addTeam, renameTeam } from "../server/teams.functions.ts";
import { ActionForm } from "./action-form.tsx";
import { plainButton, SubmitButton, TextField } from "./ui.tsx";

export const TeamForm = ({ team }: { team?: { id: string; name: string } }) => (
  <ActionForm
    action={team ? renameTeam : addTeam}
    problem="Could not save this. Try again."
    className="space-y-4"
  >
    {team && <input type="hidden" name="id" value={team.id} />}
    <TextField label="Name" name="name" defaultValue={team?.name} maxLength={60} required />
    <SubmitButton>Save</SubmitButton>
  </ActionForm>
);

/** For the captain: a number that needs no yes on WhatsApp. */
export function AddPhone({ teamId }: { teamId: string }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  if (!open)
    return (
      <button type="button" className={`mt-4 ${plainButton}`} onClick={() => setOpen(true)}>
        Add phone number
      </button>
    );
  return (
    <ActionForm
      action={addPhone}
      problem="Could not add this number. Try again."
      onDone={close}
      className="mt-4 space-y-4"
    >
      <input type="hidden" name="teamId" value={teamId} />
      <TextField label="Name" name="name" maxLength={60} required autoFocus />
      <TextField label="Phone number" name="phone" type="tel" maxLength={30} required />
      <div className="flex gap-2">
        <SubmitButton>Add</SubmitButton>
        <button type="button" className={plainButton} onClick={close}>
          Cancel
        </button>
      </div>
    </ActionForm>
  );
}
