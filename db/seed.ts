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

    type Players = { playerId?: string; guestName?: string; status: string }[];

    /** A session, with a booked court when `hours` says for how long. */
    async function play(
      by: string,
      begin: Date,
      players: Players,
      {
        court,
        hours,
        ...schedule
      }: Partial<typeof schedules.$inferInsert> & { court?: string; hours?: number },
    ) {
      const [reservation] =
        court && hours
          ? await tx
              .insert(reservations)
              .values({
                beginTimestamp: begin,
                endTimestamp: new Date(begin.getTime() + hours * 60 * 60 * 1000),
                courtLocationId: court,
                byUserId: by,
              })
              .returning()
          : [];
      const [made] = await tx
        .insert(schedules)
        .values({ beginTimestamp: begin, reservationId: reservation?.id, createdByUserId: by, ...schedule })
        .returning();
      // The first to say yes get the places, so they said it one after the other.
      const said = (index: number) => new Date(Date.now() + index);
      await tx.insert(confirmations).values(
        players.map((player, index) => ({
          ...player,
          confirmedAt: player.status === "confirmed" ? said(index) : null,
          scheduleId: made!.id,
        })),
      );
    }

    const yes = (playerId: string) => ({ playerId, status: "confirmed" });
    const guests = (...names: string[]) => names.map((guestName) => ({ guestName, status: "confirmed" }));

    // Olive invites Gus, and played with Gus last week.
    await play(olive.id, at(2, 17), [yes(olive.id), { playerId: gus.id, status: "invited" }], {
      court: park!.id,
      hours: 1.5,
    });
    await play(gus.id, at(-9, 17), [yes(gus.id), yes(olive.id)], { court: club!.id, hours: 1.5 });

    // One for each look of the calendar: no court, a walk-on, a waitlist, two on one day, and far away.
    await play(olive.id, at(4, 22), [yes(olive.id)], { format: "singles" });
    await play(olive.id, at(6, 15), [yes(olive.id), ...guests("Ana", "Bo")], {
      format: "doubles",
      walkOnCourtId: park!.id,
      endTimestamp: at(6, 17),
    });
    await play(olive.id, at(9, 15), [yes(olive.id), ...guests("Ana", "Bo", "Kim", "Lee", "Max")], {
      format: "doubles",
      court: club!.id,
      hours: 2,
    });
    await play(olive.id, at(9, 22), [yes(olive.id), ...guests("Ana")], { walkOnCourtId: park!.id });
    await play(olive.id, at(13, 22), [yes(olive.id), ...guests("Kim")], { format: "doubles" });
    await play(olive.id, at(30, 17), [yes(olive.id), ...guests("Bo")], { court: park!.id, hours: 1 });

    for (let i = 1; i <= 50; i++)
      await play(large.id, at(i, 18), [yes(large.id)], { court: park!.id, hours: 1.5 });
  });
}
