import type {
  QueryResolvers,
  MutationResolvers,
  CourtLocationRelationResolvers,
} from 'types/graphql';

import { removeNulls } from '@redwoodjs/api';

import { db } from 'src/lib/db';
import { requireRecord, visibleReservations } from 'src/lib/permissions';
import { getRequiredCurrentUser } from 'src/lib/post_auth';

export const courtLocations: QueryResolvers['courtLocations'] = () => {
  return db.courtLocation.findMany();
};

export const courtLocation: QueryResolvers['courtLocation'] = ({ id }) => {
  return db.courtLocation.findUnique({
    where: { id },
  });
};

export const createCourtLocation: MutationResolvers['createCourtLocation'] = ({
  input,
}) => {
  const currentUser = getRequiredCurrentUser();
  const addedById = currentUser.id;
  return db.courtLocation.create({
    data: { ...input, addedById },
  });
};

const requireOwnCourtLocation = (id: string) =>
  requireRecord(
    db.courtLocation.findFirst({
      where: { id, addedById: getRequiredCurrentUser().id },
    }),
  );

export const updateCourtLocation: MutationResolvers['updateCourtLocation'] =
  async ({ id, input }) => {
    await requireOwnCourtLocation(id);
    return db.courtLocation.update({
      data: removeNulls(input),
      where: { id },
    });
  };

export const deleteCourtLocation: MutationResolvers['deleteCourtLocation'] =
  async ({ id }) => {
    await requireOwnCourtLocation(id);
    return db.courtLocation.delete({
      where: { id },
    });
  };

export const CourtLocation: CourtLocationRelationResolvers = {
  addedBy: (_obj, { root }) => {
    return db.courtLocation
      .findUniqueOrThrow({ where: { id: root?.id } })
      .addedBy();
  },
  reservations: (_obj, { root }) => {
    return db.courtLocation
      .findUniqueOrThrow({ where: { id: root?.id } })
      .reservations({
        where: visibleReservations(getRequiredCurrentUser().id),
      });
  },
};
