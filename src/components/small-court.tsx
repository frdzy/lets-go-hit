import { markOf, type CourtKind, type Format, type Player } from "../../lib/places.ts";

const outline: Record<CourtKind, { strokeWidth: number; strokeDasharray?: string }> = {
  booked: { strokeWidth: 2 },
  // Dashes without length and with round ends are dots.
  needed: { strokeWidth: 2.8, strokeDasharray: "0 4.6" },
  walkOn: { strokeWidth: 2, strokeDasharray: "7 4" },
};

/**
 * A session at a glance. The outline is the court: solid is booked, dotted needs one, dashed is a walk-on.
 * The filled places are the players who confirmed, and "+2" at the corner is how many wait.
 */
export function SmallCourt({
  court,
  format,
  players,
  className = "w-10",
}: {
  court: { kind: CourtKind };
  format: Format;
  players: Player[];
  className?: string;
}) {
  const mark = markOf(court.kind, format, players);
  const doubles = mark.size === 4;
  return (
    <svg
      role="img"
      aria-label={mark.text}
      viewBox="0 0 40 26"
      className={`block shrink-0 overflow-visible ${className}`}
    >
      {Array.from({ length: mark.size }, (_, index) => (
        <rect
          key={index}
          x={index < mark.size / 2 ? 5 : 21}
          y={doubles && index % 2 ? 14 : 5}
          width={14}
          height={doubles ? 7 : 16}
          rx={1.5}
          className={
            index < mark.playing
              ? "fill-green-800 dark:fill-green-300"
              : "fill-green-800/15 dark:fill-green-300/20"
          }
        />
      ))}
      <rect
        x={1.5}
        y={1.5}
        width={37}
        height={23}
        rx={4}
        strokeLinecap={court.kind === "needed" ? "round" : undefined}
        {...outline[court.kind]}
        className="fill-none stroke-green-800 dark:stroke-green-300"
      />
      {mark.waiting > 0 && (
        <text
          x={46}
          y={31}
          textAnchor="end"
          strokeWidth={3}
          className="fill-neutral-950 stroke-white text-[11px] font-semibold [paint-order:stroke] dark:fill-neutral-50 dark:stroke-neutral-950"
        >
          +{mark.waiting}
        </text>
      )}
    </svg>
  );
}
