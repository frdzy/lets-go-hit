import { useState } from "react";
import { deleteSchedule } from "../server/schedules.functions.ts";
import { ActionForm } from "./action-form.tsx";
import { plainButton, SubmitButton } from "./ui.tsx";

/**
 * Asks on the page, because the browser's own question has a button "Cancel", which means the opposite here.
 * `hasPlayers` when someone other than the maker is on the session.
 */
export function CancelSession({ id, hasPlayers }: { id: string; hasPlayers: boolean }) {
  const [asks, setAsks] = useState(false);
  if (!asks)
    return (
      <button type="button" className={plainButton} onClick={() => setAsks(true)}>
        Cancel session
      </button>
    );
  return (
    <section aria-labelledby="cancel-session">
      <h2 id="cancel-session" className="text-xl font-semibold">
        Cancel this session?
      </h2>
      {hasPlayers && <p>The players don’t get an email, so tell them yourself.</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <ActionForm
          action={deleteSchedule}
          problem="Could not cancel this session. Try again."
          instant={{ kind: "deleted", id, to: "/" }}
        >
          <input type="hidden" name="id" value={id} />
          <SubmitButton>Yes, cancel it</SubmitButton>
        </ActionForm>
        {/* The button that opened this is gone, so the focus comes here. */}
        <button type="button" autoFocus className={plainButton} onClick={() => setAsks(false)}>
          Keep it
        </button>
      </div>
    </section>
  );
}
