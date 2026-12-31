import { createFileRoute, useHydrated, useLocation } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode, type SubmitEvent } from "react";
import { answersFor, formatName, isFullFor } from "../../lib/places.ts";
import { CourtLine } from "../components/court-line.tsx";
import { Who } from "../components/players.tsx";
import { SignIn } from "../components/sign-in.tsx";
import { SmallCourt } from "../components/small-court.tsx";
import { Time } from "../components/time.tsx";
import {
  Busy,
  button,
  Heading,
  List,
  Loading,
  nameOr,
  plainButton,
  SubmitButton,
  TextField,
} from "../components/ui.tsx";
import { joinGroup, readGroupLink } from "../server/group-link.functions.ts";
import { Route as Root } from "./__root.tsx";

const title = "You’re invited to play tennis";

/**
 * The page of the link for a group. The secret after # opens one session, and an account says who
 * joins. A chat shows the title next to the link. It is the same for each link, because a chat
 * never sends what is after #.
 */
export const Route = createFileRoute("/join")({
  head: () => ({
    meta: [{ title }, { property: "og:title", content: title }, { name: "robots", content: "noindex" }],
  }),
  component: JoinPage,
});

function JoinPage() {
  const secret = useLocation({ select: ({ hash }) => hash });
  // The server never gets what is after #, so it cannot know yet if a link is complete.
  if (!useHydrated()) return <Loading />;
  return secret ? <Join key={secret} secret={secret} /> : <Gone />;
}

const Gone = () => (
  <>
    <Heading title="This link no longer works" />
    <p>Ask the person who sent it for a new one.</p>
  </>
);

/** A full load, so nothing of the signed-out page stays. */
const openSession = (id: string) => window.location.replace(`/schedules/${id}`);

type Data = NonNullable<Awaited<ReturnType<typeof readGroupLink>>>;
type Open = Extract<Data, { kind: "open" }>;

function Join({ secret }: { secret: string }) {
  const [data, setData] = useState<Data | null | "loading" | "failed">("loading");

  useEffect(() => {
    let left = false;
    readGroupLink({ data: { secret } }).then(
      (data) => {
        if (left) return;
        // Those who are in answer on the page of the session.
        if (data?.kind === "player") openSession(data.scheduleId);
        else setData(data);
      },
      () => left || setData("failed"),
    );
    return () => void (left = true);
  }, [secret]);

  /** After someone else was faster. The page keeps what it has when this fails. */
  async function reload() {
    const data = await readGroupLink({ data: { secret } }).catch(() => undefined);
    if (data?.kind === "player") openSession(data.scheduleId);
    else if (data !== undefined) setData(data);
  }

  if (data === "loading") return <Loading />;
  if (data === "failed") return <Heading title="Could not open this link. Load the page again." />;
  if (!data) return <Gone />;
  if (data.kind === "player") return <Loading />;
  if (data.kind === "removed") return <Removed createdBy={data.createdBy} />;
  if (data.kind === "several") return <Several secret={secret} choice={data} reload={reload} />;
  return <Session secret={secret} session={data} reload={reload} />;
}

const Removed = ({ createdBy }: { createdBy: string }) => (
  <>
    <Heading title="You can’t join with this link" />
    <p>Ask {nameOr(createdBy)} for an invite.</p>
  </>
);

/** What the page shows in place of the button. */
type Step =
  | { kind: "ask" }
  | { kind: "signIn" }
  | { kind: "name" }
  | { kind: "sameName"; name: string }
  | { kind: "gone" }
  | { kind: "removed" }
  | { kind: "crowded" };

/** Everything between the press on "I'm in" and the page of the session. */
function useJoin(secret: string, reload: () => Promise<void>) {
  const me = Root.useLoaderData();
  const [step, setStep] = useState<Step>({ kind: "ask" });
  /** The session that the person chose, when the link is for several. */
  const [chosen, setChosen] = useState<string>();
  const [busy, setBusy] = useState<"same" | "other" | "ask" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // After the code, the person is signed in, but this page still has what it loaded before that.
  const [signedIn, setSignedIn] = useState(false);

  /** The person is signed in by now. */
  async function join({ name, is, id = chosen }: { name?: string; is?: "same" | "other"; id?: string }) {
    setBusy(is ?? "ask");
    setProblem(null);
    try {
      const joined = await joinGroup({ data: { secret, chosen: id, name: name || undefined, is } });
      // Stays busy until the page of the session is there.
      if ("scheduleId" in joined) return openSession(joined.scheduleId);
      if ("problem" in joined) {
        setProblem(joined.problem);
        setStep({ kind: "name" });
      } else if ("sameName" in joined) setStep({ kind: "sameName", name: joined.sameName });
      else if (joined.refused === "full") {
        await reload();
        setProblem("Someone was faster, so this court is full now.");
        setStep({ kind: "ask" });
      } else setStep({ kind: joined.refused });
    } catch {
      setProblem("Could not add you. Try again.");
      setStep({ kind: "ask" });
    }
    setBusy(null);
  }

  function start(id?: string) {
    if (busy) return;
    setChosen(id);
    setProblem(null);
    if (!me && !signedIn) setStep({ kind: "signIn" });
    else if (me && !me.name) setStep({ kind: "name" });
    else void join({ id });
  }

  return {
    step,
    chosen,
    busy,
    problem,
    start,
    join,
    goBack: () => setStep({ kind: "ask" }),
    signedIn: (name: string) => {
      setSignedIn(true);
      return join({ name });
    },
  };
}

type Joining = ReturnType<typeof useJoin>;

function Session({
  secret,
  session,
  reload,
}: {
  secret: string;
  session: Open;
  reload: () => Promise<void>;
}) {
  const joining = useJoin(secret, reload);
  const { step, busy } = joining;
  const { format, court, beginTimestamp, endTimestamp, createdBy } = session;
  const players = [...session.players, { name: "", me: true, status: "invited" as const }];
  const label = answersFor(format, players)[0]!.label;
  const isFull = isFullFor(format, players);

  if (step.kind === "gone") return <Gone />;
  if (step.kind === "removed") return <Removed createdBy={createdBy} />;
  return (
    <>
      <Heading
        title={
          isFull
            ? `This ${court.kind === "needed" ? "session" : "court"} is full`
            : `${nameOr(createdBy)} is looking for players`
        }
      />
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
      <Steps joining={joining} label={label} createdBy={createdBy} />
      {step.kind === "ask" && (
        <Busy value={busy !== null}>
          <SubmitButton
            type="button"
            className={isFull ? plainButton : button}
            onClick={() => joining.start()}
          >
            {label}
          </SubmitButton>
        </Busy>
      )}
    </>
  );
}

type Choice = Extract<Data, { kind: "several" }>;

/** The page of a link for several sessions. Each person takes one, and sees no names before that. */
function Several({
  secret,
  choice,
  reload,
}: {
  secret: string;
  choice: Choice;
  reload: () => Promise<void>;
}) {
  const joining = useJoin(secret, reload);
  const { step, busy, chosen } = joining;
  const { createdBy, sessions } = choice;
  const open = sessions.filter(({ isOpen }) => isOpen).length;
  const isAsking = step.kind === "ask";

  if (step.kind === "gone") return <Gone />;
  if (step.kind === "removed") return <Removed createdBy={createdBy} />;
  return (
    <>
      <Heading
        title={
          open > 0
            ? `${nameOr(createdBy)} has ${open} open ${open === 1 ? "court" : "courts"}`
            : "All courts are full"
        }
      />
      {open === 0 && <p className="mb-6">Ask {nameOr(createdBy)} for another time.</p>}
      {isAsking && <Steps joining={joining} label="I’m in" createdBy={createdBy} />}
      <List>
        {sessions
          .filter(({ id }) => isAsking || id === chosen)
          .map(({ id, court, format, players, beginTimestamp, endTimestamp, isOpen }) => (
            <li key={id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <SmallCourt court={court} format={format} players={players} className="w-12" />
              <div className="min-w-0 flex-1 basis-40 break-words">
                <p className="font-medium">
                  <Time at={beginTimestamp} until={endTimestamp} />
                </p>
                <p>
                  <CourtLine court={court} begin={beginTimestamp} />
                </p>
                <p>{isOpen ? formatName[format] : "Full"}</p>
              </div>
              {isAsking && isOpen && (
                <Busy value={busy !== null && id === chosen}>
                  <SubmitButton type="button" onClick={() => joining.start(id)}>
                    I’m in
                  </SubmitButton>
                </Busy>
              )}
            </li>
          ))}
      </List>
      {!isAsking && (
        <div className="mt-8 space-y-6">
          <Steps joining={joining} label="I’m in" createdBy={createdBy} />
          <button type="button" className={plainButton} disabled={busy !== null} onClick={joining.goBack}>
            See all courts
          </button>
        </div>
      )}
    </>
  );
}

/** What the person still has to say, and what went wrong. Shows nothing when there is neither. */
function Steps({ joining, label, createdBy }: { joining: Joining; label: string; createdBy: string }) {
  const { step, busy, problem, join } = joining;
  return (
    <>
      {problem && (
        <p role="alert" className="mb-4">
          {problem}
        </p>
      )}
      {step.kind === "crowded" && <p role="status">The list is full</p>}
      {step.kind === "signIn" && (
        <Narrow>
          <SignIn askName submit={label} onSignedIn={joining.signedIn} />
        </Narrow>
      )}
      {step.kind === "name" && (
        <Narrow>
          <form
            method="post"
            className="space-y-4"
            onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
              event.preventDefault();
              void join({ name: String(new FormData(event.currentTarget).get("name")) });
            }}
          >
            <TextField label="Name" name="name" autoComplete="name" maxLength={60} autoFocus required />
            <Busy value={busy !== null}>
              <SubmitButton>{label}</SubmitButton>
            </Busy>
          </form>
        </Narrow>
      )}
      {step.kind === "sameName" && (
        <>
          <p className="mb-4 font-medium break-words">
            {nameOr(createdBy)} added {step.name} already. Is that you?
          </p>
          <div className="flex flex-wrap gap-2">
            <Busy value={busy === "same"}>
              <SubmitButton type="button" onClick={() => void join({ is: "same" })}>
                Yes, that’s me
              </SubmitButton>
            </Busy>
            <Busy value={busy === "other"}>
              <SubmitButton type="button" className={plainButton} onClick={() => void join({ is: "other" })}>
                No, someone else
              </SubmitButton>
            </Busy>
          </div>
        </>
      )}
    </>
  );
}

const Narrow = ({ children }: { children: ReactNode }) => <div className="max-w-sm">{children}</div>;
