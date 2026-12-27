import { useState, type ReactNode, type SubmitEvent } from "react";
import { Busy, Heading, link, SubmitButton, TextField } from "./ui.tsx";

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

/** Asks for an email address, then for the code that it gets. A new address makes a new account. */
export function SignIn({
  headings = false,
  askName = false,
  submit = "Sign in",
  onSignedIn,
  children,
}: {
  /** For a page that is only about this. */
  headings?: boolean;
  /** For someone who goes on from here to other people, who see the name. */
  askName?: boolean;
  /** The last button. */
  submit?: string;
  /** The form stays busy until this is done. */
  onSignedIn: (name: string) => unknown;
  /** Only next to the first step. */
  children?: ReactNode;
}) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function send(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    setPending(true);
    if (email) {
      const otp = String(data.get("code")).replace(/\D/g, "");
      const problem = await call("sign-in/email-otp", { email, otp });
      setProblem(problem);
      if (!problem) return onSignedIn(name);
    } else {
      const address = String(data.get("email")).trim();
      const problem = await call("email-otp/send-verification-otp", { email: address, type: "sign-in" });
      setProblem(problem);
      if (!problem) {
        setName(String(data.get("name") ?? ""));
        setEmail(address);
      }
    }
    setPending(false);
  }

  return (
    <>
      {headings && <Heading title={email ? "Enter your code" : "Sign in"} />}
      <form method="post" onSubmit={send} className="space-y-4">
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
          <>
            {askName && (
              <TextField
                key="name"
                label="Name"
                name="name"
                autoComplete="name"
                defaultValue={name}
                maxLength={60}
                autoFocus
                required
              />
            )}
            <TextField key="email" label="Email" name="email" type="email" autoComplete="email" required />
          </>
        )}
        {problem && <p role="alert">{problem}</p>}
        <Busy value={pending}>
          <SubmitButton>{email ? submit : "Email me a code"}</SubmitButton>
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
      {!email && children}
    </>
  );
}
