import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { shareText, type Shared } from "../../lib/share-text.ts";
import { makeGroupLink, turnOffGroupLink } from "../server/group-link.functions.ts";
import { ActionForm } from "./action-form.tsx";
import { useChanges } from "./changes.tsx";
import { Busy, plainButton, SubmitButton, TextField } from "./ui.tsx";

const withoutYear = new Intl.DateTimeFormat(undefined, {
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
  return { scheduleId, isOn: isOn || link !== null, link, busy, make, forget: () => setLink(null) };
}

type Group = ReturnType<typeof useGroupLink>;

export const InviteGroupButton = ({ group }: { group: Group }) => (
  <Busy value={group.busy}>
    <SubmitButton type="button" className={plainButton} onClick={() => void group.make()}>
      Invite a group
    </SubmitButton>
  </Busy>
);

const isPhone = () => "share" in navigator && window.matchMedia("(pointer: coarse)").matches;

export function GroupLink({ group, begin, ...shared }: { group: Group; begin: Date } & Shared) {
  const [copied, setCopied] = useState(false);

  async function share() {
    setCopied(false);
    const link = group.link ?? (await group.make());
    if (!link) return;
    const text = shareText(withoutYear.format(begin), shared, link);
    try {
      if (isPhone()) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        setCopied(true);
      }
    } catch {
      // The person closed the share sheet, or the browser wants a new tap because the link took a
      // while. The link is on the page by now, and the next tap has it at once.
    }
  }

  return (
    <div className="mt-6">
      <h3 className="mb-2 font-medium">Group link</h3>
      {group.link && (
        <div className="mb-3">
          <TextField
            key={group.link}
            label="Link"
            name="link"
            defaultValue={group.link}
            readOnly
            onFocus={(event) => event.currentTarget.select()}
          />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Busy value={group.busy}>
          <SubmitButton type="button" onClick={() => void share()}>
            Share link
          </SubmitButton>
        </Busy>
        <ActionForm
          action={turnOffGroupLink}
          question="Turn off the group link? Nobody else can join with it."
          problem="Could not turn off the link. Try again."
          onDone={group.forget}
        >
          <input type="hidden" name="scheduleId" value={group.scheduleId} />
          <SubmitButton className={plainButton}>Turn off</SubmitButton>
        </ActionForm>
        <span role="status">{copied && "Copied"}</span>
      </div>
    </div>
  );
}
