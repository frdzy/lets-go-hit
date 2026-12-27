import { createFileRoute, redirect } from "@tanstack/react-router";
import { ActionForm } from "../components/action-form.tsx";
import { SignIn } from "../components/sign-in.tsx";
import { plainButton, SubmitButton } from "../components/ui.tsx";
import { getSampleUsers, signIn } from "../server/account.functions.ts";

export const Route = createFileRoute("/login")({
  // The page around it has asked for the person already.
  loader: async ({ parentMatchPromise }) => {
    if ((await parentMatchPromise).loaderData) throw redirect({ to: "/" });
    return getSampleUsers();
  },
  component: Login,
});

function Login() {
  const sampleUsers = Route.useLoaderData();
  return (
    <div className="mx-auto max-w-sm">
      {/* A full load, so nothing of the signed-out page stays. */}
      <SignIn headings onSignedIn={() => window.location.assign("/")}>
        {sampleUsers.length > 0 && (
          <div className="mt-12 flex flex-wrap gap-2">
            {sampleUsers.map((user) => (
              <ActionForm key={user.email} action={signIn} reload>
                <input type="hidden" name="email" value={user.email} />
                <SubmitButton className={plainButton}>{user.name}</SubmitButton>
              </ActionForm>
            ))}
          </div>
        )}
      </SignIn>
    </div>
  );
}
