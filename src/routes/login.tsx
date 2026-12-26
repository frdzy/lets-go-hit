import { createFileRoute, redirect } from "@tanstack/react-router";
import { useState, type SubmitEvent } from "react";
import { ActionForm } from "../components/action-form.tsx";
import { Busy, Heading, link, plainButton, SubmitButton, TextField } from "../components/ui.tsx";
import { getSampleUsers, signIn } from "../server/account.functions.ts";

export const Route = createFileRoute("/login")({
  // The page around it has asked for the person already.
  loader: async ({ parentMatchPromise }) => {
    if ((await parentMatchPromise).loaderData) throw redirect({ to: "/" });
    return getSampleUsers();
  },
  component: Login,
});

/** The two calls of lib/create-auth.ts. Gives the problem, or null when all went well. */
async function call(path: string, body: Record<string, string>) {
  const response = await fetch(`/api/auth/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => null);
  if (response?.ok) return null;
  if (response?.status === 429) return "Too many tries. Wait a minute, then try again.";
  const { code } = ((await response?.json().catch(() => null)) ?? {}) as { code?: string };
  if (code === "INVALID_OTP" || code === "OTP_EXPIRED") return "This code is wrong or too old.";
  if (code === "TOO_MANY_ATTEMPTS") return "Too many tries. Ask for a new code.";
  if (code === "INVALID_EMAIL") return "Check the email address.";
  return "Something went wrong. Try again.";
}

function Login() {
  const sampleUsers = Route.useLoaderData();
  const [email, setEmail] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    setPending(true);
    if (email) {
      const otp = String(data.get("code")).replace(/\D/g, "");
      const problem = await call("sign-in/email-otp", { email, otp });
      setProblem(problem);
      // A full load, so nothing of the signed-out page stays.
      if (!problem) return window.location.assign("/");
    } else {
      const address = String(data.get("email")).trim();
      const problem = await call("email-otp/send-verification-otp", { email: address, type: "sign-in" });
      setProblem(problem);
      if (!problem) setEmail(address);
    }
    setPending(false);
  }

  return (
    <div className="mx-auto max-w-sm">
      <Heading title={email ? "Enter your code" : "Sign in"} />
      <form method="post" onSubmit={submit} className="space-y-4">
        {email ? (
          <>
            <p className="break-words">We sent a code to {email}.</p>
            <TextField
              key="code"
              label="Code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              required
            />
          </>
        ) : (
          <TextField key="email" label="Email" name="email" type="email" autoComplete="email" required />
        )}
        {problem && <p role="alert">{problem}</p>}
        <Busy value={pending}>
          <SubmitButton>{email ? "Sign in" : "Email me a code"}</SubmitButton>
        </Busy>
        {email && (
          <button
            type="button"
            disabled={pending}
            className={`${link} ml-4`}
            onClick={() => {
              setEmail("");
              setProblem(null);
            }}
          >
            Start again
          </button>
        )}
      </form>

      {sampleUsers.length > 0 && !email && (
        <div className="mt-12 flex flex-wrap gap-2">
          {sampleUsers.map((user) => (
            <ActionForm key={user.email} action={signIn} reload>
              <input type="hidden" name="email" value={user.email} />
              <SubmitButton className={plainButton}>{user.name}</SubmitButton>
            </ActionForm>
          ))}
        </div>
      )}
    </div>
  );
}
