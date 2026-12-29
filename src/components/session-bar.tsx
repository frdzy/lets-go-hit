import type { ReactNode } from "react";
import { answersFor, myState, placesToFill, type Format } from "../../lib/places.ts";
import { phoneText } from "../../lib/phone.ts";
import type { Shared } from "../../lib/share-text.ts";
import { AnswerForm } from "./answer-form.tsx";
import { useGroupLink } from "./group-link.tsx";
import { GuestButtons, InvitePanel, isNewGuest, PlayerPanel, type Listed } from "./players.tsx";
import { button, nameOr, plainButton } from "./ui.tsx";

/** What is open in the bar in place of its rows: the ways to invite, or one player by id. */
export type OpenPanel = { kind: "invite" } | { kind: "player"; id: string } | null;

type Props = {
  scheduleId: string;
  begin: Date;
  court: Shared["court"];
  format: Format;
  players: Listed[];
  mine: boolean;
  /** True for the captain of the team that the session is for. */
  captain: boolean;
  team: string | null;
  /** True when a link lets a group join. */
  groupLink: boolean;
  open: OpenPanel;
  setOpen: (open: OpenPanel) => void;
};

/**
 * What waits for this person, and the buttons for it. It stays at the bottom of the screen, so the answer
 * is always in reach.
 */
export function SessionBar({ open, setOpen, ...props }: Props) {
  const { scheduleId, begin, court, format, players, mine, captain, team } = props;
  const group = useGroupLink(scheduleId, props.groupLink);
  const close = () => setOpen(null);
  const chosen = open?.kind === "player" && players.find(({ id }) => id === open.id);

  const guest = mine || captain ? players.find(isNewGuest) : undefined;
  const state = myState(format, players);
  // The maker deletes the session in place of saying no.
  const answers = answersFor(format, players).filter(({ answer }) => !mine || answer === "confirmed");
  const toFill = placesToFill(format, players);
  const rows = [
    guest && (
      <Row
        key="guest"
        title={
          guest.canAdd
            ? `${nameOr(guest.name)} is new. On your team?`
            : `${nameOr(guest.name)} is new to ${team ?? "this team"}`
        }
        // Everyone picks their own name on WhatsApp, so the number says who it is.
        detail={guest.phone ? phoneText(guest.phone) : undefined}
        buttons={guest.canAdd ? 2 : 1}
      >
        <GuestButtons scheduleId={scheduleId} player={guest} />
      </Row>
    ),
    state && !(mine && answers.length === 0) && (
      <Row key="answer" {...state} buttons={answers.length}>
        <AnswerForm id={scheduleId} answers={answers} />
      </Row>
    ),
    mine && (
      <Row key="invite" title={toFill.title} buttons={1}>
        <button
          type="button"
          className={toFill.wanted ? button : plainButton}
          onClick={() => setOpen({ kind: "invite" })}
        >
          Invite
        </button>
      </Row>
    ),
  ].filter((row) => !!row);

  if (!chosen && open?.kind !== "invite" && rows.length === 0) return null;
  return (
    <section
      aria-label="What you can do"
      className="sticky bottom-0 z-1 mt-auto max-h-[85dvh] overflow-y-auto border-t border-current/15 bg-white pt-4 pb-6 dark:bg-neutral-950 [&_button]:min-h-12"
    >
      <div className="mx-auto max-w-2xl px-4">
        {chosen ? (
          <div className="[&>div>form>button]:w-full [&>div>button]:w-full">
            <PlayerPanel key={chosen.id} {...{ scheduleId, format, players, mine, close }} player={chosen} />
          </div>
        ) : open?.kind === "invite" && mine ? (
          <div className="[&>div>button]:w-full [&>div>form>button]:w-full">
            <InvitePanel {...{ scheduleId, begin, court, format, group, close }} />
          </div>
        ) : (
          <div className="divide-y divide-current/15 [&>*]:py-4 [&>*:first-child]:pt-0 [&>*:last-child]:pb-0">
            {rows}
          </div>
        )}
      </div>
    </section>
  );
}

/** One button goes next to the words. Two go under them on a phone, because they do not fit next to them. */
const Row = ({
  title,
  detail,
  buttons,
  children,
}: {
  title: string;
  detail?: string;
  buttons: number;
  children: ReactNode;
}) => (
  <div
    className={`flex justify-between gap-x-4 gap-y-3 ${
      buttons > 1 ? "flex-col sm:flex-row sm:items-center" : "items-center"
    }`}
  >
    <div className="min-w-0 break-words">
      <p role="status" className="text-xl font-semibold">
        {title}
      </p>
      {detail && <p>{detail}</p>}
    </div>
    {buttons > 1 ? (
      <div className="grid shrink-0 grid-cols-2 gap-2 [&_button]:w-full max-sm:[&_button]:px-2">
        {children}
      </div>
    ) : (
      <div className="shrink-0">{children}</div>
    )}
  </div>
);
