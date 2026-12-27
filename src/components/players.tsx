import { useRef, useState } from "react";
import { statusText, type Format, type Player } from "../../lib/places.ts";
import {
  addConfirmedName,
  invitePlayer,
  invitePlayerAgain,
  removePlayer,
  wantPhoneInvite,
} from "../server/players.functions.ts";
import { ActionForm } from "./action-form.tsx";
import { TimeZoneField } from "./time.tsx";
import { button, List, nameOr, plainButton, SubmitButton, TextField } from "./ui.tsx";

type Listed = Player & { id: string; invitation: { email: string; sent: boolean } | null };
type Props = { scheduleId: string; format: Format; players: Listed[]; mine: boolean };

/** Everyone on a schedule. Its creator can add and remove players here. */
export const Players = ({ scheduleId, format, players, mine }: Props) => (
  <section className="mb-8">
    <h2 className="mb-2 font-medium">Players</h2>
    <List>
      {players.map((player) => (
        <li key={player.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
          <div className="min-w-0 flex-1 basis-40 break-words">
            {nameOr(player.name)}
            {player.me && " (you)"}: {statusText(format, players, player)}
            {player.invitation && (
              <div>
                {player.invitation.email}
                {!player.invitation.sent && ", email not sent"}
              </div>
            )}
          </div>
          {mine && !player.me && (
            <div className="flex gap-2">
              {player.invitation && player.status === "invited" && (
                <ActionForm action={invitePlayerAgain} problem="Could not send the invite. Try again.">
                  <PlayerFields scheduleId={scheduleId} id={player.id} />
                  <TimeZoneField />
                  <SubmitButton className={plainButton}>Send again</SubmitButton>
                </ActionForm>
              )}
              <ActionForm
                action={removePlayer}
                question={`Remove ${nameOr(player.name)}?`}
                problem={`Could not remove ${nameOr(player.name)}. Try again.`}
              >
                <PlayerFields scheduleId={scheduleId} id={player.id} />
                <SubmitButton className={plainButton}>Remove</SubmitButton>
              </ActionForm>
            </div>
          )}
        </li>
      ))}
    </List>
    {mine && <AddPlayer scheduleId={scheduleId} />}
  </section>
);

const PlayerFields = ({ scheduleId, id }: { scheduleId: string; id: string }) => (
  <>
    <input type="hidden" name="scheduleId" value={scheduleId} />
    <input type="hidden" name="id" value={id} />
  </>
);

function AddPlayer({ scheduleId }: { scheduleId: string }) {
  const [open, setOpen] = useState<"invite" | "name" | null>(null);
  const close = () => setOpen(null);
  if (!open)
    return (
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className={button} onClick={() => setOpen("invite")}>
          Invite a friend
        </button>
        <button type="button" className={plainButton} onClick={() => setOpen("name")}>
          Add confirmed name
        </button>
      </div>
    );
  return open === "invite" ? (
    <InviteForm scheduleId={scheduleId} close={close} />
  ) : (
    <ActionForm
      action={addConfirmedName}
      problem="Could not add this player. Try again."
      onDone={close}
      className="mt-4 space-y-4"
    >
      <input type="hidden" name="scheduleId" value={scheduleId} />
      <TextField label="Name" name="name" maxLength={60} required autoFocus />
      <div className="flex gap-2">
        <SubmitButton>Add</SubmitButton>
        <CancelButton close={close} />
      </div>
    </ActionForm>
  );
}

const CancelButton = ({ close }: { close: () => void }) => (
  <button type="button" className={plainButton} onClick={close}>
    Cancel
  </button>
);

const choice = `${plainButton} flex-1 aria-pressed:bg-green-800/15 aria-pressed:text-green-900 dark:aria-pressed:bg-green-300/20 dark:aria-pressed:text-green-200`;

function InviteForm({ scheduleId, close }: { scheduleId: string; close: () => void }) {
  const [by, setBy] = useState<"email" | "phone">("email");
  const counted = useRef(false);

  /** There are no phone invites yet. The server only counts who wants them. */
  function choosePhone() {
    setBy("phone");
    if (counted.current) return;
    counted.current = true;
    wantPhoneInvite({ data: { scheduleId } }).catch(() => {});
  }

  return (
    <ActionForm
      action={invitePlayer}
      problem="Could not send the invite. Try again."
      onDone={close}
      className="mt-4 space-y-4"
    >
      <input type="hidden" name="scheduleId" value={scheduleId} />
      <TimeZoneField />
      <TextField label="Friend’s name" name="name" maxLength={60} required autoFocus />
      <div role="group" aria-label="Invite by" className="flex gap-2">
        <button type="button" aria-pressed={by === "email"} className={choice} onClick={() => setBy("email")}>
          Email
        </button>
        <button type="button" aria-pressed={by === "phone"} className={choice} onClick={choosePhone}>
          Phone
        </button>
      </div>
      {by === "email" ? (
        <TextField label="Friend’s email" name="email" type="email" maxLength={254} required />
      ) : (
        <p role="alert">Phone invites are coming soon</p>
      )}
      <div className="flex gap-2">
        {by === "email" && <SubmitButton>Send invite</SubmitButton>}
        <CancelButton close={close} />
      </div>
    </ActionForm>
  );
}
