import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useTransition, type ComponentProps, type SubmitEvent } from "react";

type Action = ((options: { data: FormData }) => Promise<unknown>) & { url: string };

/** A date field has no time zone, and the server cannot know the person's. The browser does. */
function addTimeZones(form: HTMLFormElement, data: FormData) {
  for (const field of form.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]'))
    data.set(field.name, field.value && new Date(field.value).toISOString());
}

/** A form that calls a server function, then loads the page's data again. */
export function ActionForm({
  action,
  question,
  ...props
}: {
  action: Action;
  /** Asks this first, for a step that nobody can undo. */
  question?: string;
} & Omit<ComponentProps<"form">, "action" | "method" | "onSubmit">) {
  const router = useRouter();
  const send = useServerFn(action);
  // An error in a transition goes to the page's error message. Elsewhere, nobody would see it.
  const [pending, startTransition] = useTransition();

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || (question && !window.confirm(question))) return;
    const form = event.currentTarget;
    const data = new FormData(form, event.nativeEvent.submitter);
    addTimeZones(form, data);
    startTransition(async () => {
      await send({ data });
      await router.invalidate();
    });
  }

  return <form {...props} method="post" action={action.url} onSubmit={submit} />;
}
