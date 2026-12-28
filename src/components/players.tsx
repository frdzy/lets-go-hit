import { useRef, useState } from "react";
import { answersFor, needsYes, statusText, type Format, type Player } from "../../lib/places.ts";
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
import { AnswerForm } from "./answer-form.tsx";
import { GroupLink, InviteGroupButton, useGroupLink } from "./group-link.tsx";
import { TimeZoneField } from "./time.tsx";
import { button, Choices, List, nameOr, plainButton, SubmitButton, TextField } from "./ui.tsx";

type Listed = Player & {
  id: string;
  invitation: { email: string; sent: boolean } | null;
  /** True for the captain, when this player is not on the team. */
  canAdd: boolean;
};
type Props = {
  scheduleId: string;
  begin: Date;
  court: Shared["court"];
  format: Format;
  players: Listed[];
  mine: boolean;
  /** True for the captain of the team that the session is for. */
  captain: boolean;
  /** True for someone who waits for a yes. The names of the others are not in `players`. */
  namesHidden: boolean;
  /** True when a link lets a group join. */
  groupLink: boolean;
};

/** Everyone in a session. Its creator can add and remove players here. */
export const Players = ({ scheduleId, format, players, mine, captain, namesHidden, ...session }: Props) => (
  <section className="mb-8">
    <h2 className="mb-2 font-medium">Players</h2>
    <List>
      {players
        .filter(({ me }) => me || !namesHidden)
        .map((player) => (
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
            {player.me && <MyAnswer scheduleId={scheduleId} format={format} players={players} mine={mine} />}
            {needsYes(player) && !player.me && (mine || captain) && (
              <div className="flex flex-wrap gap-2">
                <ActionForm action={sayYes} problem="Could not save your yes. Try again.">
                  <PlayerFields scheduleId={scheduleId} id={player.id} />
                  <SubmitButton>Yes</SubmitButton>
                </ActionForm>
                {player.canAdd && (
                  <ActionForm action={sayYes} problem="Could not save your yes. Try again.">
                    <PlayerFields scheduleId={scheduleId} id={player.id} />
                    <input type="hidden" name="toTeam" value="true" />
                    <SubmitButton className={plainButton}>Yes, and add to the team</SubmitButton>
                  </ActionForm>
                )}
                <ActionForm
                  action={removePlayer}
                  question={`Say no to ${nameOr(player.name)}? They can’t join this session again with the link.`}
                  problem={`Could not remove ${nameOr(player.name)}. Try again.`}
                >
                  <PlayerFields scheduleId={scheduleId} id={player.id} />
                  <SubmitButton className={plainButton}>No</SubmitButton>
                </ActionForm>
              </div>
            )}
            {player.canAdd && !needsYes(player) && (
              <ActionForm action={addToTeam} problem="Could not add this player to the team. Try again.">
                <PlayerFields scheduleId={scheduleId} id={player.id} />
                <SubmitButton className={plainButton}>Add to the team</SubmitButton>
              </ActionForm>
            )}
            {mine && !player.me && !needsYes(player) && (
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
    {namesHidden && <p className="mt-4">You’ll see who plays when the captain or the organizer says yes.</p>}
    {mine && <Invites scheduleId={scheduleId} format={format} {...session} />}
  </section>
);

function MyAnswer({
  scheduleId,
  format,
  players,
  mine,
}: Pick<Props, "scheduleId" | "format" | "players" | "mine">) {
  // The creator deletes the session in place of saying no.
  const answers = answersFor(format, players).filter(({ answer }) => !mine || answer === "confirmed");
  return (
    answers.length > 0 && (
      <div className="flex flex-wrap gap-2">
        <AnswerForm id={scheduleId} answers={answers} />
      </div>
    )
  );
}

const PlayerFields = ({ scheduleId, id }: { scheduleId: string; id: string }) => (
  <>
    <input type="hidden" name="scheduleId" value={scheduleId} />
    <input type="hidden" name="id" value={id} />
  </>
);

function Invites({
  scheduleId,
  groupLink,
  ...shared
}: Pick<Props, "scheduleId" | "groupLink" | "begin" | "court" | "format">) {
  const group = useGroupLink(scheduleId, groupLink);
  return (
    <>
      {group.isOn && <GroupLink group={group} {...shared} />}
      <AddPlayer scheduleId={scheduleId} group={group} />
    </>
  );
}

function AddPlayer({ scheduleId, group }: { scheduleId: string; group: ReturnType<typeof useGroupLink> }) {
  const [open, setOpen] = useState<"invite" | "name" | null>(null);
  const close = () => setOpen(null);
  if (!open)
    return (
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className={button} onClick={() => setOpen("invite")}>
          Invite a friend
        </button>
        {!group.isOn && <InviteGroupButton group={group} />}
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
      className="mt-4 space-y-4"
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
      <div className="flex gap-2">
        {by === "email" && <SubmitButton>Send invite</SubmitButton>}
        <CancelButton close={close} />
      </div>
    </ActionForm>
  );
}
