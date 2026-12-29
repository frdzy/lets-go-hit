import { createFileRoute, Link, useHydrated, useLocation } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { answersFor, arrange, gameName, type Answer } from "../../lib/places.ts";
import { CourtLine } from "../components/court-line.tsx";
import { Who } from "../components/players.tsx";
import { SmallCourt } from "../components/small-court.tsx";
import { Time } from "../components/time.tsx";
import {
  Busy,
  button,
  Heading,
  link,
  Loading,
  nameOr,
  plainButton,
  SubmitButton,
} from "../components/ui.tsx";
import { answerInvite, readInvite } from "../server/players.functions.ts";
import { Route as Root } from "./__root.tsx";

/**
 * The page of the link in an email. It needs no account: the secret after # is the key, and
 * only this page sends it to the server. Opening it changes nothing, because some mail programs
 * open each link by themselves.
 */
export const Route = createFileRoute("/invites")({
  head: () => ({ meta: [{ name: "robots", content: "noindex" }] }),
  component: InvitePage,
});

function InvitePage() {
  const secret = useLocation({ select: ({ hash }) => hash });
  // The server never gets what is after #, so it cannot know yet if a link is complete.
  if (!useHydrated()) return <Loading />;
  return secret ? <Invite key={secret} secret={secret} /> : <Gone />;
}

const Gone = () => (
  <>
    <Heading title="This invite no longer works" />
    <p>Ask the person who sent it for a new one.</p>
  </>
);

type Data = NonNullable<Awaited<ReturnType<typeof readInvite>>>;

function Invite({ secret }: { secret: string }) {
  const me = Root.useLoaderData();
  const [invite, setInvite] = useState<Data | null | "loading" | "failed">("loading");
  const [busy, setBusy] = useState<Answer | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let left = false;
    readInvite({ data: { secret } }).then(
      (data) => left || setInvite(data),
      () => left || setInvite("failed"),
    );
    return () => void (left = true);
  }, [secret]);

  if (invite === "loading") return <Loading />;
  if (invite === "failed") return <Heading title="Could not open this invite. Load the page again." />;
  if (!invite) return <Gone />;

  async function send(answer: Answer) {
    if (busy) return;
    setBusy(answer);
    setFailed(false);
    try {
      setInvite(await answerInvite({ data: { secret, answer } }));
    } catch {
      setFailed(true);
    }
    setBusy(null);
  }

  const { format, players, court, beginTimestamp, endTimestamp } = invite;
  const you = players.find((player) => player.me);
  const waiting = you ? arrange(format, players).waiting.indexOf(you) : -1;
  const said =
    you?.status === "declined"
      ? "You can’t make it"
      : waiting >= 0
        ? `You are number ${waiting + 1} on the waitlist`
        : you?.status === "confirmed" && "You’re in";
  return (
    <>
      <Heading title={`${nameOr(invite.createdBy)} invited you to play ${gameName(format)}`} />
      <div className="mb-6 flex items-center gap-4">
        <SmallCourt court={court} format={format} players={players} className="w-16" />
        <div className="min-w-0">
          <p className="font-medium">
            <Time at={beginTimestamp} until={endTimestamp} />
          </p>
          <p className="break-words">
            <CourtLine court={court} begin={beginTimestamp} />
          </p>
        </div>
      </div>
      <div className="mb-8">
        <Who format={format} players={players} />
      </div>
      <p role="status" className="mb-4 font-medium empty:hidden">
        {said}
      </p>
      {failed && (
        <p role="alert" className="mb-4">
          Could not save your answer. Try again.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {answersFor(format, players).map(({ answer, label }) => (
          <Busy key={answer} value={busy === answer}>
            <SubmitButton
              type="button"
              className={answer === "confirmed" ? button : plainButton}
              onClick={() => void send(answer)}
            >
              {label}
            </SubmitButton>
          </Busy>
        ))}
      </div>
      {said && (
        <p className="mt-8">
          <Link to={me ? "/" : "/login"} className={link}>
            {me ? "See your calendar" : "Sign in to see your calendar"}
          </Link>
        </p>
      )}
    </>
  );
}
