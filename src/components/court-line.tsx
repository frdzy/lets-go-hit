import { Clock, Time } from "./time.tsx";

type Props = {
  court:
    | { kind: "needed" }
    | { kind: "booked"; name: string; beginTimestamp: Date; endTimestamp: Date }
    | { kind: "walkOn"; name: string };
  /** When the session begins. A reservation that begins at another time shows both of its times. */
  begin: Date;
};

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
