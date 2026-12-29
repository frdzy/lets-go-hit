import { useRef, useState, type ReactNode } from "react";
import {
  arrange,
  needsYes,
  formatName,
  groups,
  places,
  roomText,
  statusText,
  type Format,
  type Player,
  type Status,
} from "../../lib/places.ts";
import { phoneText } from "../../lib/phone.ts";
import type { Shared } from "../../lib/share-text.ts";
import {
  addConfirmedName,
  addToTeam,
  invitePlayer,
  invitePlayerAgain,
  removePlayer,
  sayYes,
  wantPhoneInvite,
} from "../server/players.functions.ts";
import { ActionForm } from "./action-form.tsx";
import { GroupLink, InviteGroupButton, type useGroupLink } from "./group-link.tsx";
import { TimeZoneField } from "./time.tsx";
import { button, Choices, link, nameOr, plainButton, SubmitButton, TextField } from "./ui.tsx";

export type Listed = Player & {
  id: string;
  invitation: { email: string; sent: boolean } | null;
  /** True for the captain, when this player is not on the team. */
  canAdd: boolean;
  /** Of someone on WhatsApp, for the one who can say yes to them. */
  phone: string | null;
};

/** Someone on the list who is not on the team, and sees no names yet. */
export const isNewGuest = (player: Player) => needsYes(player) && !player.me;

/** Who can do something about a player: the maker of the session, and the captain about someone new. */
export const canManage = (player: Listed, { mine, captain }: { mine: boolean; captain: boolean }) =>
  !player.me && (mine || (captain && (player.canAdd || isNewGuest(player))));

const PlayerFields = ({ scheduleId, id }: { scheduleId: string; id: string }) => (
  <>
    <input type="hidden" name="scheduleId" value={scheduleId} />
    <input type="hidden" name="id" value={id} />
  </>
);

/** The two answers about someone new. */
export const GuestButtons = ({ scheduleId, player }: { scheduleId: string; player: Listed }) => (
  <>
    {player.canAdd && (
      <ActionForm action={sayYes} problem="Could not add this player to the team. Try again.">
        <PlayerFields scheduleId={scheduleId} id={player.id} />
        <input type="hidden" name="toTeam" value="true" />
        <SubmitButton>Add to the team</SubmitButton>
      </ActionForm>
    )}
    <ActionForm action={sayYes} problem="Could not show the names. Try again.">
      <PlayerFields scheduleId={scheduleId} id={player.id} />
      <SubmitButton className={player.canAdd ? plainButton : button}>Show names</SubmitButton>
    </ActionForm>
  </>
);

/** Moves the focus to a panel when it opens. It is defined once, so it does not run again later. */
const focus = (panel: HTMLElement | null) => panel?.focus();

function Panel({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  /** Null when what is open has its own way back. */
  close: (() => void) | null;
}) {
  return (
    <div ref={focus} tabIndex={-1} role="group" aria-label={title} className="space-y-4 outline-none">
      <h2 className="text-xl font-semibold break-words">{title}</h2>
      {children}
      {close && (
        <button type="button" className={plainButton} onClick={close}>
          Close
        </button>
      )}
    </div>
  );
}

const statusWords: Record<Status, string> = {
  confirmed: "In",
  invited: "No answer yet",
  declined: "Can’t make it",
};

/** One player, with what the person who looks can do about them. */
export function PlayerPanel({
  scheduleId,
  format,
  players,
  player,
  mine,
  close,
}: {
  scheduleId: string;
  format: Format;
  players: Listed[];
  player: Listed;
  mine: boolean;
  close: () => void;
}) {
  const guest = isNewGuest(player);
  const place = arrange(format, players).waiting.indexOf(player) + 1;
  const { invitation } = player;
  const name = nameOr(player.name);
  return (
    <Panel title={guest ? `${name}, guest` : name} close={close}>
      <div className="break-words">
        <p>{place ? `Number ${place} on the waitlist` : statusWords[player.status]}</p>
        {player.phone && <p>{phoneText(player.phone)}</p>}
        {invitation && (
          <p>
            {invitation.email}
            {!invitation.sent && ", email not sent"}
          </p>
        )}
      </div>
      {guest && <GuestButtons scheduleId={scheduleId} player={player} />}
      {player.canAdd && !guest && (
        <ActionForm
          action={addToTeam}
          problem="Could not add this player to the team. Try again."
          onDone={close}
        >
          <PlayerFields scheduleId={scheduleId} id={player.id} />
          <SubmitButton>Add to the team</SubmitButton>
        </ActionForm>
      )}
      {mine && invitation && player.status === "invited" && (
        <ActionForm action={invitePlayerAgain} problem="Could not send the invite. Try again." onDone={close}>
          <PlayerFields scheduleId={scheduleId} id={player.id} />
          <TimeZoneField />
          <SubmitButton>Send again</SubmitButton>
        </ActionForm>
      )}
      {(mine || guest) && (
        <ActionForm
          action={removePlayer}
          question={
            guest ? `Remove ${name}? They can’t join this session again with the link.` : `Remove ${name}?`
          }
          problem={`Could not remove ${name}. Try again.`}
          onDone={close}
        >
          <PlayerFields scheduleId={scheduleId} id={player.id} />
          <SubmitButton className={plainButton}>Remove</SubmitButton>
        </ActionForm>
      )}
    </Panel>
  );
}

/** The ways to fill the places, one press away. */
export function InvitePanel({
  scheduleId,
  group,
  close,
  ...shared
}: { scheduleId: string; group: ReturnType<typeof useGroupLink>; begin: Date; close: () => void } & Shared) {
  const [form, setForm] = useState<"friend" | "name" | null>(null);
  if (form)
    return (
      <Panel title={form === "friend" ? "Email a friend" : "Add someone who said yes"} close={null}>
        {form === "friend" ? (
          <InviteForm scheduleId={scheduleId} close={close} />
        ) : (
          <NameForm scheduleId={scheduleId} close={close} />
        )}
      </Panel>
    );
  return (
    <Panel title="Invite" close={close}>
      {group.isOn ? <GroupLink group={group} {...shared} /> : <InviteGroupButton group={group} />}
      <button type="button" className={plainButton} onClick={() => setForm("friend")}>
        Email a friend
      </button>
      <button type="button" className={plainButton} onClick={() => setForm("name")}>
        Add someone who said yes
      </button>
    </Panel>
  );
}

const NameForm = ({ scheduleId, close }: { scheduleId: string; close: () => void }) => (
  <ActionForm
    action={addConfirmedName}
    problem="Could not add this player. Try again."
    onDone={close}
    className="space-y-4"
  >
    <input type="hidden" name="scheduleId" value={scheduleId} />
    <TextField label="Name" name="name" maxLength={60} required autoFocus />
    <SubmitButton>Add</SubmitButton>
    <CancelButton close={close} />
  </ActionForm>
);

const CancelButton = ({ close }: { close: () => void }) => (
  <button type="button" className={plainButton} onClick={close}>
    Cancel
  </button>
);

function InviteForm({ scheduleId, close }: { scheduleId: string; close: () => void }) {
  const [by, setBy] = useState<"email" | "phone">("email");
  const counted = useRef(false);

  /** There are no phone invites yet. The server only counts who wants them. */
  function choose(next: "email" | "phone") {
    setBy(next);
    if (next === "email" || counted.current) return;
    counted.current = true;
    wantPhoneInvite({ data: { scheduleId } }).catch(() => {});
  }

  return (
    <ActionForm
      action={invitePlayer}
      problem="Could not send the invite. Try again."
      onDone={close}
      className="space-y-4"
    >
      <input type="hidden" name="scheduleId" value={scheduleId} />
      <TimeZoneField />
      <TextField label="Friend’s name" name="name" maxLength={60} required autoFocus />
      <Choices
        label="Invite by"
        value={by}
        options={[
          ["email", "Email"],
          ["phone", "Phone"],
        ]}
        onChoose={choose}
      />
      {by === "email" ? (
        <TextField label="Friend’s email" name="email" type="email" maxLength={254} required />
      ) : (
        <p role="alert">Phone invites are coming soon</p>
      )}
      {by === "email" && <SubmitButton>Send invite</SubmitButton>}
      <CancelButton close={close} />
    </ActionForm>
  );
}

/**
 * Who plays, by name, and one line for each other group. The small court shows how full it is, so the
 * names need no picture of their own.
 */
export function Who<T extends Player>({
  format,
  players,
  showRoom = true,
  namesHidden = false,
  about,
}: {
  format: Format;
  players: T[];
  /** False when the page says how many places are open somewhere else. */
  showRoom?: boolean;
  /** For a guest of a team, who sees only how many there are. */
  namesHidden?: boolean;
  /** A short note after a name, and what a press on the name does. */
  about?: (player: T) => { note?: string; onPress?: () => void };
}) {
  const game = formatName[places(format, players).format];
  const room = roomText(format, players);
  const { playing, waiting, invited, declined } = groups(format, players);
  const names = (label: string, those: T[]) => (
    <ul aria-label={label} className="flex min-w-0 flex-wrap gap-x-1.5">
      {those.map((player, index) => {
        const { note, onPress } = about?.(player) ?? {};
        const name = player.me ? (label === "Playing" ? "You" : "you") : nameOr(player.name);
        return (
          <li key={index} className="min-w-0 break-words not-last:after:content-[',']">
            {onPress ? (
              <button
                type="button"
                // Taller than its line, so that a finger finds it.
                className={`-my-2 max-w-full py-2 break-words active:opacity-75 ${link}`}
                aria-label={`${name}: ${statusText(format, players, player)}`}
                onClick={onPress}
              >
                {name}
              </button>
            ) : (
              name
            )}
            {note && ` (${note})`}
          </li>
        );
      })}
    </ul>
  );
  return (
    <section aria-label={game} className="space-y-2">
      <h2>
        {game}
        {showRoom && `, ${room.charAt(0).toLowerCase()}${room.slice(1)}`}
      </h2>
      {namesHidden ? (
        <HiddenPlayers count={players.filter(({ me }) => !me).length} />
      ) : (
        <>
          {playing.length > 0 && (
            <div className="text-xl leading-8 font-semibold">{names("Playing", playing)}</div>
          )}
          {(
            [
              ["Waitlist", waiting],
              ["No answer yet", invited],
              ["Can’t make it", declined],
            ] as const
          ).map(
            ([label, those]) =>
              those.length > 0 && (
                <div key={label} className="flex gap-x-1.5 leading-7">
                  <span className="shrink-0">{label}:</span>
                  {names(label, those)}
                </div>
              ),
          )}
        </>
      )}
    </section>
  );
}

/** Why there are no names, for a guest of a team. */
const HiddenPlayers = ({ count }: { count: number }) =>
  count > 0 && (
    <p className="flex gap-2">
      <svg aria-hidden viewBox="0 0 16 16" className="mt-1 size-4 shrink-0" fill="none" stroke="currentColor">
        <rect x="3" y="7" width="10" height="7" rx="1.5" strokeWidth="1.5" />
        <path d="M5.5 7V4.5a2.5 2.5 0 0 1 5 0V7" strokeWidth="1.5" />
      </svg>
      <span className="min-w-0 flex-1">
        {count} other {count === 1 ? "player" : "players"}. Only the team sees names. On the team? Ask the
        captain to add you.
      </span>
    </p>
  );
