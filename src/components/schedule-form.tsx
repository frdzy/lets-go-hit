import { addSchedule, updateSchedule } from "../server/schedules.functions.ts";
import { ActionForm } from "./action-form.tsx";
import { useTimeText } from "./time.tsx";
import { SelectField, SubmitButton, TimeField } from "./ui.tsx";

type Reservation = { id: string; beginTimestamp: Date; court: string };
type Props = {
  /** The person's own reservations that no schedule uses. */
  open: Reservation[];
  schedule?: { id: string; beginTimestamp: Date; reservation: Reservation | null };
};

export function ScheduleForm({ open, schedule }: Props) {
  const timeText = useTimeText();
  const current = schedule?.reservation;
  return (
    <ActionForm
      action={schedule ? updateSchedule : addSchedule}
      problem="Could not save this. Try again."
      className="space-y-4"
    >
      {schedule && <input type="hidden" name="id" value={schedule.id} />}
      <TimeField label="Begin" name="beginTimestamp" at={schedule?.beginTimestamp} />
      <SelectField label="Reservation" name="reservationId" defaultValue={current?.id}>
        <option value="">None</option>
        {(current ? [current, ...open] : open).map(({ id, beginTimestamp, court }) => (
          <option key={id} value={id}>
            {court}, {timeText(beginTimestamp)}
          </option>
        ))}
      </SelectField>
      <SubmitButton>Save</SubmitButton>
    </ActionForm>
  );
}
