import { Link } from "@tanstack/react-router";
import { useState, type MouseEvent } from "react";
import { formatName, formats, type Format } from "../../lib/places.ts";
import { addSchedule, updateSchedule } from "../server/schedules.functions.ts";
import { ActionForm } from "./action-form.tsx";
import { button, Choices, SelectField, SubmitButton, TimeField } from "./ui.tsx";

type Court =
  | { kind: "needed" }
  | { kind: "booked"; id: string; beginTimestamp: Date; endTimestamp: Date }
  | { kind: "walkOn"; id: string };
type Props = {
  courts: { id: string; name: string }[];
  schedule?: {
    id: string;
    beginTimestamp: Date;
    endTimestamp: Date | null;
    format: Format;
    court: Court;
  };
  /** For a new session, the day that the person chose, such as "2027-01-03". */
  day?: string;
};

export function ScheduleForm({ courts, schedule, day }: Props) {
  const court = schedule?.court ?? { kind: "needed" };
  const [kind, setKind] = useState(court.kind);
  // Most people book from the time at which they begin.
  const [from, setFrom] = useState("");
  const canSave = kind === "needed" || courts.length > 0;

  function choose(next: Court["kind"], event: MouseEvent<HTMLButtonElement>) {
    const begin = event.currentTarget.form?.elements.namedItem("beginTimestamp");
    if (begin instanceof HTMLInputElement) setFrom(begin.value);
    setKind(next);
  }

  return (
    <ActionForm
      action={schedule ? updateSchedule : addSchedule}
      problem="Could not save this. Try again."
      className="space-y-4"
    >
      {schedule && <input type="hidden" name="id" value={schedule.id} />}
      <TimeField
        label="Begin"
        name="beginTimestamp"
        at={schedule?.beginTimestamp ?? (day ? new Date(`${day}T18:00`) : undefined)}
      />
      <TimeField label="End (optional)" name="endTimestamp" at={schedule?.endTimestamp} required={false} />
      <SelectField label="Game" name="format" defaultValue={schedule?.format ?? "either"}>
        {formats.toReversed().map((format) => (
          <option key={format} value={format}>
            {formatName[format]}
          </option>
        ))}
      </SelectField>
      <input type="hidden" name="court" value={kind} />
      <Choices
        label="Court"
        value={kind}
        options={[
          ["needed", "Needs a court"],
          ["booked", "Booked"],
          ["walkOn", "Walk-on"],
        ]}
        onChoose={choose}
      />
      {!canSave && (
        <Link to="/court-locations/new" className={button}>
          Add a court first
        </Link>
      )}
      {kind !== "needed" && canSave && (
        <SelectField
          label="Which court"
          name="courtLocationId"
          defaultValue={court.kind === "needed" ? undefined : court.id}
        >
          {courts.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </SelectField>
      )}
      {kind === "booked" && canSave && (
        <>
          <TimeField
            label="Booked from"
            name="bookedFrom"
            at={court.kind === "booked" ? court.beginTimestamp : undefined}
            value={from}
          />
          <TimeField
            label="Booked until"
            name="bookedUntil"
            at={court.kind === "booked" ? court.endTimestamp : undefined}
          />
        </>
      )}
      {canSave && <SubmitButton>Save</SubmitButton>}
    </ActionForm>
  );
}
