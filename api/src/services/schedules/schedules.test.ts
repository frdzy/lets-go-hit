import type { Schedule } from '@prisma/client';

import {
  schedules,
  schedule,
  createSchedule,
  updateSchedule,
  deleteSchedule,
} from './schedules';
import type { StandardScenario } from './schedules.scenarios';

// Generated boilerplate tests do not account for all circumstances
// and can fail without adjustments, e.g. Float.
//           Please refer to the RedwoodJS Testing Docs:
//       https://redwoodjs.com/docs/testing#testing-services
// https://redwoodjs.com/docs/testing#jest-expect-type-considerations

const signInAs = (id: string) => mockCurrentUser({ id, email: id });

describe('schedules', () => {
  scenario('returns own schedules', async (scenario: StandardScenario) => {
    signInAs(scenario.schedule.one.createdByUserId);
    const created = await createSchedule({
      input: { beginTimestamp: '2022-12-04T23:27:17.813Z' },
    });
    const result = await schedules({});

    expect(result).toEqual([created]);
  });

  scenario('returns a single schedule', async (scenario: StandardScenario) => {
    signInAs(scenario.schedule.one.createdByUserId);
    const result = await schedule({ id: scenario.schedule.one.id });

    expect(result).toEqual(scenario.schedule.one);
  });

  scenario('creates a schedule', async (scenario: StandardScenario) => {
    signInAs(scenario.schedule.two.createdByUserId);
    const result = (await createSchedule({
      input: {
        beginTimestamp: '2022-12-04T23:27:17.813Z',
      },
    })) as Schedule;

    expect(result.beginTimestamp).toEqual(new Date('2022-12-04T23:27:17.813Z'));
    expect(result.createdByUserId).toEqual(
      scenario.schedule.two.createdByUserId,
    );
  });

  scenario('updates a schedule', async (scenario: StandardScenario) => {
    signInAs(scenario.schedule.one.createdByUserId);
    const original = (await schedule({
      id: scenario.schedule.one.id,
    })) as Schedule;
    const result = await updateSchedule({
      id: original.id,
      input: { beginTimestamp: '2022-12-05T23:27:17.813Z' },
    });

    expect(result.beginTimestamp).toEqual(new Date('2022-12-05T23:27:17.813Z'));
  });

  scenario('deletes a schedule', async (scenario: StandardScenario) => {
    signInAs(scenario.schedule.one.createdByUserId);
    const original = (await deleteSchedule({
      id: scenario.schedule.one.id,
    })) as Schedule;
    const result = await schedule({ id: original.id });

    expect(result).toEqual(null);
  });
});
