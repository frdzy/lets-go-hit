import { useState } from "react";
import { formatName, hasRoom, type CourtKind, type Format, type Player } from "../../lib/places.ts";
import { shareSeveralText } from "../../lib/share-text.ts";
import { makeLinkForSeveral } from "../server/group-link.functions.ts";
import { useChanges } from "./changes.tsx";
import { CourtLine } from "./court-line.tsx";
import { LinkField, send, withoutYear } from "./group-link.tsx";
import { SmallCourt } from "./small-court.tsx";
import { Time } from "./time.tsx";
import { Busy, List, plainButton, SubmitButton } from "./ui.tsx";

type Session = {
  id: string;
  beginTimestamp: Date;
  court: { kind: CourtKind } & Parameters<typeof CourtLine>[0]["court"];
  format: Format;
  players: Player[];
  mine: boolean;
  team: unknown;
};

/** The person's own coming sessions with a court and a free place. Those of a team have their own rules. */
const openOf = <S extends Session>(sessions: S[], now: Date) =>
  sessions.filter(
    ({ mine, team, court, beginTimestamp, format, players }) =>
      mine && !team && court.kind !== "needed" && beginTimestamp > now && hasRoom(format, players),
  );

/** One link for several courts, where each player takes one. Only for someone with more than one to offer. */
export function InviteToCourts({ sessions, now }: { sessions: Session[]; now: Date }) {
  const [isAsking, setIsAsking] = useState(false);
  const open = openOf(sessions, now);
  if (open.length < 2) return null;
  if (isAsking) return <Panel sessions={open} close={() => setIsAsking(false)} />;
  return (
    <button type="button" className={`${plainButton} mt-4 w-full`} onClick={() => setIsAsking(true)}>
      Invite to {open.length} open courts
    </button>
  );
}

function Panel({ sessions, close }: { sessions: Session[]; close: () => void }) {
  const { tell } = useChanges();
  // Those that the person took off, so that every court is on at first.
  const [off, setOff] = useState<string[]>([]);
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const chosen = sessions.filter(({ id }) => !off.includes(id));

  function choose(id: string, isOn: boolean) {
    setOff(isOn ? off.filter((each) => each !== id) : [...off, id]);
    // The link is only for the courts that were on.
    setLink(null);
    setCopied(false);
  }

  async function make() {
    tell(null);
    setBusy(true);
    let made: string | null = null;
    try {
      const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
      const scheduleIds = chosen.map(({ id }) => id);
      const answer = await makeLinkForSeveral({ data: { scheduleIds, timeZone } });
      if ("problem" in answer) tell(answer.problem);
      else setLink((made = answer.link));
    } catch {
      tell("Could not make the link. Try again.");
    }
    setBusy(false);
    return made;
  }

  async function share() {
    setCopied(false);
    const ready = link ?? (await make());
    if (!ready) return;
    const lines = chosen.map(({ beginTimestamp, format, court }) => ({
      time: withoutYear.format(beginTimestamp),
      format,
      court,
    }));
    setCopied(await send(shareSeveralText(lines, ready)));
  }

  return (
    <section aria-labelledby="open-courts" className="mt-6 mb-10 space-y-4">
      <h2 id="open-courts" className="text-xl font-semibold">
        Invite to open courts
      </h2>
      <List>
        {sessions.map(({ id, beginTimestamp, court, format, players }) => (
          <li key={id}>
            <label className="flex cursor-pointer items-center gap-4 py-3">
              <input
                type="checkbox"
                className="size-5 shrink-0 accent-green-800 dark:accent-green-300"
                checked={!off.includes(id)}
                disabled={busy}
                onChange={(event) => choose(id, event.currentTarget.checked)}
              />
              <SmallCourt court={court} format={format} players={players} className="w-12" />
              <span className="min-w-0 flex-1 break-words">
                <span className="block font-medium">
                  <Time at={beginTimestamp} />
                </span>
                <span className="block">
                  <CourtLine court={court} begin={beginTimestamp} />
                </span>
                <span className="block">{formatName[format]}</span>
              </span>
            </label>
          </li>
        ))}
      </List>
      {link && <LinkField link={link} />}
      <div className="flex flex-wrap items-center gap-2">
        {chosen.length > 0 && (
          <Busy value={busy}>
            <SubmitButton type="button" onClick={() => void share()}>
              Share one link
            </SubmitButton>
          </Busy>
        )}
        <button type="button" className={plainButton} onClick={close}>
          Close
        </button>
        <span role="status">{copied && "Copied"}</span>
      </div>
    </section>
  );
}
