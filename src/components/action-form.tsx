import { isRedirect, useRouter } from "@tanstack/react-router";
import { useState, type ComponentProps, type SubmitEvent } from "react";
import { z } from "zod";
import { useChanges, type Change } from "./changes.tsx";
import { Busy } from "./ui.tsx";

type Action = ((options: { data: FormData; fetch?: typeof fetch }) => Promise<unknown>) & { url: string };

/** A date field has no time zone, and the server cannot know the person's. The browser does. */
function addTimeZones(form: HTMLFormElement, data: FormData) {
  for (const field of form.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]'))
    data.set(field.name, field.value && new Date(field.value).toISOString());
}

/** The browser finishes this call also when the person closes or reloads the page. */
const lastingFetch: typeof fetch = (input, init) => fetch(input, { ...init, keepalive: true });

const refusal = z.object({ problem: z.string() });

/** Calls the server. Gives the page that it sends the person to, or why it refused, if any. */
async function call(action: Action, data: FormData, lasting: boolean) {
  const answer = await action({ data, fetch: lasting ? lastingFetch : undefined }).catch((error: unknown) => {
    if (isRedirect(error)) return error;
    throw error;
  });
  return { next: isRedirect(answer) ? answer : null, refused: refusal.safeParse(answer).data?.problem };
}

/**
 * A form that calls a server function, then loads the page's data again.
 * Its `SubmitButton` shows that it works. When the server refuses, the form stays as the person
 * filled it in, and a message says so.
 */
export function ActionForm({
  action,
  question,
  problem = "Something went wrong. Try again.",
  instant,
  reload,
  onDone,
  ...props
}: {
  action: Action;
  /** Asks this first, for a step that nobody can undo. */
  question?: string;
  /** What to say when it fails. */
  problem?: string;
  /**
   * Shows this change at once and opens the page `to`, before the server answers.
   * Only for a change that is safe to take back, so never for something that the person typed.
   */
  instant?: Change & { to?: "/" | "/reservations" | "/court-locations" };
  /** Loads the whole page after it, so nothing of the person before stays in the browser. */
  reload?: boolean;
  /** Runs when the server has done it and the page shows it, for example to close the form. */
  onDone?: () => void;
} & Omit<ComponentProps<"form">, "action" | "method" | "onSubmit">) {
  const router = useRouter();
  const { start, undo, tell } = useChanges();
  // Not a transition: React would hold back every page change until the server answers.
  const [busy, setBusy] = useState(false);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (question && !window.confirm(question))) return;
    const form = event.currentTarget;
    const data = new FormData(form, event.nativeEvent.submitter);
    addTimeZones(form, data);

    tell(null);
    setBusy(true);
    if (instant) {
      start(instant);
      if (instant.to) void router.navigate({ to: instant.to });
    }
    try {
      // An instant change looks done already, so the person may leave before the server has it.
      const { next, refused } = await call(action, data, !!instant);
      if (refused !== undefined) {
        if (instant) undo(instant);
        tell(refused);
        setBusy(false);
        return;
      }
      if (reload) return window.location.assign("/");
      if (instant && next?.options.to === instant.to) {
        await router.invalidate();
      } else {
        // Another page than expected is the sign-in page, so the server changed nothing.
        if (instant) undo(instant);
        // The next page must not start with old data, such as a list without the new record.
        router.clearCache();
        const current = router.invalidate();
        await (next ? router.navigate(router.resolveRedirect(next).options) : current);
      }
      onDone?.();
    } catch {
      if (instant) undo(instant);
      tell(problem);
    }
    setBusy(false);
  }

  return (
    <Busy value={busy}>
      <form {...props} method="post" action={action.url} onSubmit={submit} />
    </Busy>
  );
}
