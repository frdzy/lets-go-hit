import type { Prisma } from '@prisma/client';

import { ForbiddenError } from '@redwoodjs/graphql-server';

import { db } from 'src/lib/db';
import { getRequiredCurrentUser } from 'src/lib/post_auth';

/**
 * Who can see and change what:
 *
 * - An account: only that person. Others see the name, never the email address.
 * - A court: everyone signed in sees it. Only the person who added it changes it.
 * - A schedule: its creator and its players see it. Only its creator changes it.
 * - A reservation: its owner sees and changes it. The people on a schedule that
 *   uses it see it too.
 * - A confirmation: the people on its schedule see it. Only the player changes
 *   it. The player and the schedule's creator can delete it.
 */

export const visibleSchedules = (userId: string) =>
  ({
    OR: [
      { createdByUserId: userId },
      { confirmations: { some: { playerId: userId } } },
    ],
  }) satisfies Prisma.ScheduleWhereInput;

export const visibleReservations = (userId: string) =>
  ({
    OR: [
      { byUserId: userId },
      { schedules: { some: visibleSchedules(userId) } },
    ],
  }) satisfies Prisma.ReservationWhereInput;

export const visibleConfirmations = (userId: string) =>
  ({
    schedule: visibleSchedules(userId),
  }) satisfies Prisma.ConfirmationWhereInput;

/**
 * Give it a query for the record that also asks for the user. The error is the
 * same for a record of someone else and for a record that does not exist.
 */
export async function requireRecord<T>(
  query: Promise<T | null> | T | null,
): Promise<T> {
  const record = await query;
  if (!record) {
    throw new ForbiddenError("You don't have permission to do that.");
  }
  return record;
}

export const requireOwnReservation = (id: string) =>
  requireRecord(
    db.reservation.findFirst({
      where: { id, byUserId: getRequiredCurrentUser().id },
    }),
  );
