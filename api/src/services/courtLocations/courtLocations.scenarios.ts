import type { Prisma, CourtLocation } from '@prisma/client';

import type { ScenarioData } from '@redwoodjs/testing/api';

export const standard = defineScenario<Prisma.CourtLocationCreateArgs>({
  courtLocation: {
    one: {
      data: { name: 'String', addedBy: { create: { email: 'String1' } } },
    },
    two: {
      data: { name: 'String', addedBy: { create: { email: 'String2' } } },
    },
  },
});

export type StandardScenario = ScenarioData<
  CourtLocation,
  'courtLocation',
  'one' | 'two'
>;
