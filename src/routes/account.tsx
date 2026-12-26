import { createFileRoute, redirect } from "@tanstack/react-router";
import { ActionForm } from "../components/action-form.tsx";
import { button, Heading, TextField } from "../components/ui.tsx";
import { getMe, saveName } from "../server/account.functions.ts";

export const Route = createFileRoute("/account")({
  loader: async () => {
    const me = await getMe();
    if (!me) throw redirect({ to: "/login" });
    return me;
  },
  component: Account,
});

function Account() {
  const me = Route.useLoaderData();
  return (
    <>
      <Heading title={me.name ? "Your account" : "What is your name?"} />
      <ActionForm action={saveName} className="space-y-4">
        <TextField
          label="Name"
          name="name"
          defaultValue={me.name}
          autoComplete="name"
          maxLength={200}
          required
        />
        <button className={button}>Save</button>
      </ActionForm>
    </>
  );
}
