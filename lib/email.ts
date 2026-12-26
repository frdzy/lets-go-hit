type Settings = { url: string; key: string | undefined; from: string };

/** Sends the code with Resend. Without a key, a local app prints the code in place of sending it. */
export async function sendCodeByEmail(
  { url, key, from }: Settings,
  { email, code, minutes, local }: { email: string; code: string; minutes: number; local: boolean },
) {
  if (!key) {
    if (!local) throw new Error("RESEND_API_KEY is missing, so no code can be sent.");
    console.log(`Sign-in code for ${email}: ${code}`);
    return;
  }
  const response = await fetch(url, {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      from,
      to: [email],
      subject: `${code} is your sign-in code`,
      text: `Your code for Let's Go Play Tennis is ${code}.\n\nIt works for ${minutes} minutes. If you did not ask for it, ignore this email.`,
    }),
  });
  if (!response.ok) throw new Error(`Resend answered ${response.status}: ${await response.text()}`);
}
