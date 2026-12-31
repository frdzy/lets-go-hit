import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { shareText, type Shared } from "../../lib/share-text.ts";
import { makeGroupLink, turnOffGroupLink } from "../server/group-link.functions.ts";
import { ActionForm } from "./action-form.tsx";
import { useChanges } from "./changes.tsx";
import { Busy, plainButton, SubmitButton, TextField } from "./ui.tsx";

export const withoutYear = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

/**
 * The link that lets a group join. The server keeps only its hash, so this page has a link only
 * from when it was made until the page closes. After that, sharing makes one more.
 */
export function useGroupLink(scheduleId: string, isOn: boolean) {
  const router = useRouter();
  const { tell } = useChanges();
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function make() {
    if (busy) return null;
    tell(null);
    setBusy(true);
    let made: string | null = null;
    try {
      const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
      const answer = await makeGroupLink({ data: { scheduleId, timeZone } });
      if ("problem" in answer) tell(answer.problem);
      else {
        made = answer.link;
        setLink(made);
        await router.invalidate();
      }
    } catch {
      tell("Could not make the link. Try again.");
    }
    setBusy(false);
    return made;
  }
  return { scheduleId, isOn: isOn || link !== null, link, busy, make };
}

type Group = ReturnType<typeof useGroupLink>;

export const InviteGroupButton = ({ group }: { group: Group }) => (
  <Busy value={group.busy}>
    <SubmitButton type="button" onClick={() => void group.make()}>
      Share a link with a group
    </SubmitButton>
  </Busy>
);

const isPhone = () => "share" in navigator && window.matchMedia("(pointer: coarse)").matches;

/** Opens the share sheet of a phone. On a computer, copies the text and gives true. */
export async function send(text: string) {
  try {
    if (isPhone()) await navigator.share({ text });
    else {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // The person closed the share sheet, or the browser wants a new tap because the link took a
    // while. The link is on the page by now, and the next tap has it at once.
  }
  return false;
}

export function GroupLink({ group, begin, ...shared }: { group: Group; begin: Date } & Shared) {
  const [copied, setCopied] = useState(false);

  async function share() {
    setCopied(false);
    const link = group.link ?? (await group.make());
    if (!link) return;
    setCopied(await send(shareText(withoutYear.format(begin), shared, link)));
  }

  return (
    <div>
      {group.link && (
        <div className="mb-3">
          <LinkField link={group.link} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Busy value={group.busy}>
          <SubmitButton type="button" onClick={() => void share()}>
            Share the link
          </SubmitButton>
        </Busy>
        <span role="status">{copied && "Copied"}</span>
      </div>
    </div>
  );
}

export const LinkField = ({ link }: { link: string }) => (
  <TextField
    key={link}
    label="Link"
    name="link"
    defaultValue={link}
    readOnly
    onFocus={(event) => event.currentTarget.select()}
  />
);

/** On the page to edit a session, because a full session needs no care: nobody has to turn off its link. */
export const TurnOffLink = ({ scheduleId }: { scheduleId: string }) => (
  <ActionForm
    action={turnOffGroupLink}
    question="Turn off the group link? Nobody else can join with it."
    problem="Could not turn off the link. Try again."
  >
    <input type="hidden" name="scheduleId" value={scheduleId} />
    <SubmitButton className={plainButton}>Turn off the link</SubmitButton>
  </ActionForm>
);
