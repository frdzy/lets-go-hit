import { createContext, use, useState, type ReactNode } from "react";
import { withAnswer, type Player } from "../../lib/places.ts";
import { plainButton } from "./ui.tsx";

/** A change that the pages show at once, before the server has answered. */
export type Change = { kind: "deleted" | "confirmed" | "declined"; id: string };

type Changes = {
  /** True from the click on. False again when the server refuses the change. */
  shows: (kind: Change["kind"], id: string) => boolean;
  /** The schedule as it is after this person's answer. */
  withMyAnswer: <P extends Player, T extends { id: string; players: P[] }>(schedule: T) => T;
  start: (change: Change) => void;
  undo: (change: Change) => void;
  /** Shows a message on any page, also when the person has moved on. Null takes it away. */
  tell: (problem: string | null) => void;
};

const Context = createContext<Changes | null>(null);

/** Someone can change their answer, so a new one takes the place of the last. */
const isAnswer = ({ kind }: Change) => kind !== "deleted";
const replaces = (a: Change, b: Change) => a.id === b.id && isAnswer(a) && isAnswer(b);

const same = (a: Change, b: Change) => a.kind === b.kind && a.id === b.id;

/** Around all pages, so a change stays when the person opens another page. */
export function ChangesProvider({ children }: { children: ReactNode }) {
  const [changes, setChanges] = useState<Change[]>([]);
  const [problem, tell] = useState<string | null>(null);

  const shows: Changes["shows"] = (kind, id) => changes.some((change) => same(change, { kind, id }));

  return (
    <Context
      value={{
        shows,
        withMyAnswer: (schedule) => {
          const answer = (["confirmed", "declined"] as const).find((kind) => shows(kind, schedule.id));
          return answer ? { ...schedule, players: withAnswer(schedule.players, answer) } : schedule;
        },
        start: (change) => setChanges((all) => [...all.filter((each) => !replaces(change, each)), change]),
        undo: (change) => setChanges((all) => all.filter((each) => !same(each, change))),
        tell,
      }}
    >
      {children}
      {problem && (
        <div
          role="alert"
          // At the top: on a phone, it would cover the button at the end of a long form.
          className="fixed inset-x-4 top-4 z-10 mx-auto flex max-w-md items-center justify-between gap-4 rounded-md bg-neutral-950 px-4 py-3 text-white shadow-lg dark:bg-neutral-50 dark:text-neutral-950"
        >
          <p className="min-w-0 break-words">{problem}</p>
          <button type="button" className={plainButton} onClick={() => tell(null)}>
            Close
          </button>
        </div>
      )}
    </Context>
  );
}

export function useChanges() {
  const changes = use(Context);
  if (!changes) throw new Error("Use this inside ChangesProvider.");
  return changes;
}
