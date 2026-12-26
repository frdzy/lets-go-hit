import { createFileRoute, redirect } from "@tanstack/react-router";
import { ActionForm } from "../components/action-form.tsx";
import { Heading, SubmitButton, TextField } from "../components/ui.tsx";
import { saveName } from "../server/account.functions.ts";

export const Route = createFileRoute("/account")({
  // The page around it has asked for the person already.
  loader: async ({ parentMatchPromise }) => {
    const me = (await parentMatchPromise).loaderData;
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
      <ActionForm action={saveName} problem="Could not save this. Try again." className="space-y-4">
        <TextField
          label="Name"
          name="name"
          defaultValue={me.name}
          autoComplete="name"
          maxLength={200}
          required
        />
        <SubmitButton>Save</SubmitButton>
      </ActionForm>
    </>
  );
}
