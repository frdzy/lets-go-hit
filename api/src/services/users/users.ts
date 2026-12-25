import type {
  QueryResolvers,
  MutationResolvers,
  UserRelationResolvers,
} from 'types/graphql';

import { db } from 'src/lib/db';
import {
  requireRecord,
  visibleConfirmations,
  visibleReservations,
  visibleSchedules,
} from 'src/lib/permissions';
import { getRequiredCurrentUser } from 'src/lib/post_auth';

export const userCount: QueryResolvers['userCount'] = () => {
  return db.user.count();
};

export const user: QueryResolvers['user'] = ({ id }) => {
  return db.user.findUnique({
    where: { id },
  });
};

const requireSelf = async (id: string) => {
  const currentUser = getRequiredCurrentUser();
  await requireRecord(id === currentUser.id ? currentUser : null);
};

export const updateUser: MutationResolvers['updateUser'] = async ({
  id,
  input,
}) => {
  await requireSelf(id);
  let { email, name } = input;
  if (email === null) {
    email = undefined;
  }
  if (name === null) {
    name = undefined;
  }
  return db.user.update({
    data: { email, name },
    where: { id },
  });
};

export const deleteUser: MutationResolvers['deleteUser'] = async ({ id }) => {
  await requireSelf(id);
  return db.user.delete({
    where: { id },
  });
};

// Any signed-in person can reach another person's account through a court or a
// schedule, so each field here returns only what both of them can see.
export const User: UserRelationResolvers = {
  email: (_obj, { root }) => {
    return root.id === getRequiredCurrentUser().id
      ? (root.email ?? null)
      : null;
  },
  courtLocationsAdded: (_obj, { root }) => {
    return db.user
      .findUniqueOrThrow({ where: { id: root?.id } })
      .courtLocationsAdded();
  },
  reservations: (_obj, { root }) => {
    return db.user.findUniqueOrThrow({ where: { id: root?.id } }).reservations({
      where: visibleReservations(getRequiredCurrentUser().id),
    });
  },
  createdSchedules: (_obj, { root }) => {
    return db.user
      .findUniqueOrThrow({ where: { id: root?.id } })
      .createdSchedules({
        where: visibleSchedules(getRequiredCurrentUser().id),
      });
  },
  schedules: async (_obj, { root }) => {
    const results = await db.confirmation.findMany({
      where: {
        playerId: root.id,
        ...visibleConfirmations(getRequiredCurrentUser().id),
      },
      include: {
        schedule: true,
      },
    });
    return results.map((r) => r.schedule);
  },
  confirmations: (_obj, { root }) => {
    return db.user
      .findUniqueOrThrow({ where: { id: root?.id } })
      .confirmations({
        where: visibleConfirmations(getRequiredCurrentUser().id),
      });
  },
};
