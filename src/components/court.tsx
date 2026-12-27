import { formatName, places, type CourtKind, type Format, type Player } from "../../lib/places.ts";
import { CourtOutline } from "./court-outline.tsx";

const looks = {
  player: "border-transparent bg-green-800 text-white dark:bg-green-300 dark:text-neutral-950",
  you: "border-dashed border-green-800 text-green-900 dark:border-green-300 dark:text-green-200",
  invited: "border-transparent bg-green-800/15 text-green-900 dark:bg-green-300/20 dark:text-green-200",
  open: "border-transparent bg-green-800/15 text-green-900 dark:bg-green-300/20 dark:text-green-200",
};
/** With "either", the last two places are not sure yet. */
const maybe = "border-current/25 font-normal";

/** A court from above, with one place for each player. The net is in the middle, from top to bottom. */
export function Court({ kind, format, players }: { kind: CourtKind; format: Format; players: Player[] }) {
  const court = places(format, players);
  return (
    <section className="mb-8" aria-label={formatName[court.format]}>
      <h2 className="mb-2 font-medium">{formatName[court.format]}</h2>
      <div className="relative max-w-md">
        <svg aria-hidden className="absolute top-px left-px size-[calc(100%-2px)] overflow-visible">
          <CourtOutline kind={kind} dots={132} dashes={60} dotSize={4} width="100%" height="100%" rx={7} />
        </svg>
        <ul
          className={`relative grid auto-cols-fr gap-1.5 p-2 ${
            court.format === "doubles" ? "grid-flow-col grid-rows-2" : "grid-cols-2"
          }`}
        >
          {court.places.map(({ kind: place, text, ifDoubles }, index) => (
            <li
              key={index}
              className={`flex min-w-0 items-center justify-center rounded border-2 px-2 text-center font-medium ${
                court.format === "singles" ? "py-8" : "py-4"
              } ${ifDoubles ? maybe : looks[place]}`}
            >
              <span className="min-w-0 break-words">{text}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
