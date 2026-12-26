import type { Db } from "./queries.ts";
import { confirmations, courtLocations, reservations, schedules, users } from "./schema.ts";

/** One sample user for each case that a page must handle. */
export const scenarios = [
  { name: "Empty", email: "empty@example.com" },
  { name: "Olive", email: "olive@example.com" },
  { name: "Gus", email: "gus@example.com" },
  { name: "Large", email: "large@example.com" },
];

const day = 24 * 60 * 60 * 1000;

/** Adds the sample data to an empty database. Safe to run again. */
export async function seed(db: Db) {
  await db.transaction(async (tx) => {
    const people = await tx.insert(users).values(scenarios).onConflictDoNothing().returning();
    const [, olive, gus, large] = people;
    if (!olive || !gus || !large) return;

    const [park, club] = await tx
      .insert(courtLocations)
      .values([
        {
          name: "Golden Gate Park",
          address: "50 Bowling Green Dr",
          notes: "Lights until 9 PM",
          addedById: olive.id,
        },
        { name: "Made-up Tennis Club", addedById: gus.id },
      ])
      .returning();

    const at = (days: number, hour: number) =>
      new Date(Math.floor(Date.now() / day) * day + days * day + hour * 60 * 60 * 1000);

    /** A booked court and its schedule. */
    async function play(by: string, court: string, begin: Date, players: { id: string; status: string }[]) {
      const [reservation] = await tx
        .insert(reservations)
        .values({
          beginTimestamp: begin,
          endTimestamp: new Date(begin.getTime() + 90 * 60 * 1000),
          courtLocationId: court,
          byUserId: by,
        })
        .returning();
      const [schedule] = await tx
        .insert(schedules)
        .values({ beginTimestamp: begin, reservationId: reservation!.id, createdByUserId: by })
        .returning();
      await tx
        .insert(confirmations)
        .values(players.map(({ id, status }) => ({ playerId: id, status, scheduleId: schedule!.id })));
    }

    // Olive invites Gus, and played with Gus last week.
    await play(olive.id, park!.id, at(2, 17), [
      { id: olive.id, status: "confirmed" },
      { id: gus.id, status: "invited" },
    ]);
    await play(gus.id, club!.id, at(-7, 17), [
      { id: gus.id, status: "confirmed" },
      { id: olive.id, status: "confirmed" },
    ]);
    for (let i = 1; i <= 50; i++)
      await play(large.id, park!.id, at(i, 18), [{ id: large.id, status: "confirmed" }]);
  });
}
