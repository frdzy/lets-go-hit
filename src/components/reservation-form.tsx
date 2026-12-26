import { Link } from "@tanstack/react-router";
import { addReservation, updateReservation } from "../server/reservations.functions.ts";
import { ActionForm } from "./action-form.tsx";
import { button, SelectField, SubmitButton, TimeField } from "./ui.tsx";

type Props = {
  courts: { id: string; name: string }[];
  reservation?: { id: string; beginTimestamp: Date; endTimestamp: Date; courtLocationId: string };
};

export function ReservationForm({ courts, reservation }: Props) {
  if (courts.length === 0)
    return (
      <Link to="/court-locations/new" className={button}>
        Add a court first
      </Link>
    );
  return (
    <ActionForm
      action={reservation ? updateReservation : addReservation}
      problem="Could not save this. Try again."
      className="space-y-4"
    >
      {reservation && <input type="hidden" name="id" value={reservation.id} />}
      <TimeField label="Begin" name="beginTimestamp" at={reservation?.beginTimestamp} />
      <TimeField label="End" name="endTimestamp" at={reservation?.endTimestamp} />
      <SelectField label="Court" name="courtLocationId" defaultValue={reservation?.courtLocationId}>
        {courts.map((court) => (
          <option key={court.id} value={court.id}>
            {court.name}
          </option>
        ))}
      </SelectField>
      <SubmitButton>Save</SubmitButton>
    </ActionForm>
  );
}
