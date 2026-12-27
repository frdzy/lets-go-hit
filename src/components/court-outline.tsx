import type { CourtKind } from "../../lib/places.ts";

/**
 * How the line goes. A dash and its gap add up to 1, so that a whole number of them fits around.
 * A dash without length and with round ends is a dot.
 */
const lines: Record<CourtKind, { strokeDasharray?: string; strokeLinecap?: "round" }> = {
  booked: {},
  needed: { strokeDasharray: "0 1", strokeLinecap: "round" },
  walkOn: { strokeDasharray: "0.64 0.36" },
};

/** The outline of a court, in an svg: solid is booked, dotted needs one, dashed is a walk-on. */
export function CourtOutline({
  kind,
  dots,
  dashes,
  dotSize,
  ...rect
}: {
  kind: CourtKind;
  /** How many go around the court */
  dots: number;
  dashes: number;
  dotSize: number;
  x?: number;
  y?: number;
  width: number | string;
  height: number | string;
  rx: number;
}) {
  return (
    <rect
      {...rect}
      {...lines[kind]}
      strokeWidth={kind === "needed" ? dotSize : 2}
      pathLength={{ booked: undefined, needed: dots, walkOn: dashes }[kind]}
      className="fill-none stroke-green-800 dark:stroke-green-300"
    />
  );
}
