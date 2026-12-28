import { addTeam, renameTeam } from "../server/teams.functions.ts";
import { ActionForm } from "./action-form.tsx";
import { SubmitButton, TextField } from "./ui.tsx";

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
