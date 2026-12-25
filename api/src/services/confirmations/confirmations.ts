import type {
  QueryResolvers,
  MutationResolvers,
  ConfirmationRelationResolvers,
} from 'types/graphql';

import { removeNulls } from '@redwoodjs/api';

import { db } from 'src/lib/db';
import {
  requireRecord,
  visibleConfirmations,
  visibleSchedules,
} from 'src/lib/permissions';
import { getRequiredCurrentUser } from 'src/lib/post_auth';

export const confirmations: QueryResolvers['confirmations'] = () => {
  return db.confirmation.findMany({
    where: visibleConfirmations(getRequiredCurrentUser().id),
  });
};

export const confirmation: QueryResolvers['confirmation'] = ({ id }) => {
  return db.confirmation.findFirst({
    where: { id, ...visibleConfirmations(getRequiredCurrentUser().id) },
  });
};

const requireVisibleSchedule = (id: string) =>
  requireRecord(
    db.schedule.findFirst({
      where: { id, ...visibleSchedules(getRequiredCurrentUser().id) },
    }),
  );

export const createConfirmation: MutationResolvers['createConfirmation'] =
  async ({ input }) => {
    const currentUser = getRequiredCurrentUser();
    await requireVisibleSchedule(input.scheduleId);
    return db.confirmation.create({
      data: { ...input, playerId: currentUser.id, status: 'confirmed' },
    });
  };

export const updateConfirmation: MutationResolvers['updateConfirmation'] =
  async ({ id, input }) => {
    await requireRecord(
      db.confirmation.findFirst({
        where: { id, playerId: getRequiredCurrentUser().id },
      }),
    );
    if (input.scheduleId) {
      await requireVisibleSchedule(input.scheduleId);
    }
    return db.confirmation.update({
      data: removeNulls(input),
      where: { id },
    });
  };

export const deleteConfirmation: MutationResolvers['deleteConfirmation'] =
  async ({ id }) => {
    const userId = getRequiredCurrentUser().id;
    await requireRecord(
      db.confirmation.findFirst({
        where: {
          id,
          OR: [{ playerId: userId }, { schedule: { createdByUserId: userId } }],
        },
      }),
    );
    return db.confirmation.delete({
      where: { id },
    });
  };

export const Confirmation: ConfirmationRelationResolvers = {
  player: (_obj, { root }) => {
    return db.confirmation
      .findUniqueOrThrow({ where: { id: root?.id } })
      .player();
  },
  schedule: (_obj, { root }) => {
    return db.confirmation
      .findUniqueOrThrow({ where: { id: root?.id } })
      .schedule();
  },
  status: (_obj, { root }) => {
    return root.status === 'confirmed' ? root.status : 'invited';
  },
};
