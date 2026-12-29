import { Clock, DayAndClock, Time } from "./time.tsx";

type Props = {
  court:
    | { kind: "needed" }
    | { kind: "booked"; name: string; beginTimestamp: Date; endTimestamp: Date }
    | { kind: "walkOn"; name: string };
  /** When the session begins. A reservation that begins at another time shows both of its times. */
  begin: Date;
};

/** On the page of a session, under the name of the court. */
export function CourtStatus({ court, begin }: Props) {
  if (court.kind === "needed") return null;
  if (court.kind === "walkOn") return "Walk-on";
  const { beginTimestamp: from, endTimestamp: until } = court;
  if (from.getTime() === begin.getTime())
    return (
      <>
        Court booked until <Clock at={until} />
      </>
    );
  return (
    <>
      Court booked <DayAndClock at={from} until={until} sameDayAs={begin} />
    </>
  );
}

export function CourtLine({ court, begin }: Props) {
  if (court.kind === "needed") return "Needs a court";
  if (court.kind === "walkOn") return `Walk-on at ${court.name}`;
  if (court.beginTimestamp.getTime() === begin.getTime())
    return (
      <>
        {court.name} until <Clock at={court.endTimestamp} />
      </>
    );
  return (
    <>
      {court.name}, booked for <Time at={court.beginTimestamp} until={court.endTimestamp} />
    </>
  );
}
