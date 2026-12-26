import { addCourt, updateCourt } from "../server/courts.functions.ts";
import { ActionForm } from "./action-form.tsx";
import { SubmitButton, TextField } from "./ui.tsx";

type Court = { id: string; name: string; address: string | null; notes: string | null };

export const CourtForm = ({ court }: { court?: Court }) => (
  <ActionForm
    action={court ? updateCourt : addCourt}
    problem="Could not save this. Try again."
    className="space-y-4"
  >
    {court && <input type="hidden" name="id" value={court.id} />}
    <TextField label="Name" name="name" defaultValue={court?.name} maxLength={200} required />
    <TextField label="Address" name="address" defaultValue={court?.address} maxLength={2000} />
    <TextField label="Notes" name="notes" defaultValue={court?.notes} maxLength={2000} />
    <SubmitButton>Save</SubmitButton>
  </ActionForm>
);
