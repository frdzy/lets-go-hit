const nameOr = (name: string) => name || "Unnamed";

type About = {
  team: string | null;
  /** True for the one who made the session. */
  mine: boolean;
  organizer: string;
  bookedBy: { name: string; me: boolean; organizer: boolean } | null;
  namesHidden: boolean;
};

/** The last line on the page of a session: whose team, who organizes and who booked. */
export function aboutText({ team, mine, organizer, bookedBy, namesHidden }: About) {
  const parts = team ? [`For ${team}.`] : [];
  if (namesHidden) return parts.join(" ");
  const both = !mine && bookedBy?.organizer;
  if (!mine) parts.push(`${nameOr(organizer)} organizes${both ? " and booked the court" : ""}.`);
  if (bookedBy && !both) parts.push(`${bookedBy.me ? "You" : nameOr(bookedBy.name)} booked the court.`);
  return parts.join(" ");
}
