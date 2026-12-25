import type { User } from '@prisma/client';

import { user, updateUser, deleteUser } from './users';
import type { StandardScenario } from './users.scenarios';

// Generated boilerplate tests do not account for all circumstances
// and can fail without adjustments, e.g. Float.
//           Please refer to the RedwoodJS Testing Docs:
//       https://redwoodjs.com/docs/testing#testing-services
// https://redwoodjs.com/docs/testing#jest-expect-type-considerations

const signInAs = (id = '') => mockCurrentUser({ id, email: id });

describe('users', () => {
  scenario('returns a single user', async (scenario: StandardScenario) => {
    const result = await user({ id: scenario.user?.one?.id ?? '' });

    expect(result).toEqual(scenario.user?.one);
  });

  scenario('updates a user', async (scenario: StandardScenario) => {
    signInAs(scenario.user?.one?.id);
    const original = (await user({ id: scenario.user?.one?.id ?? '' })) as User;
    const result = await updateUser({
      id: original.id,
      input: { email: 'String40389422' },
    });

    expect(result.email).toEqual('String40389422');
  });

  scenario('deletes a user', async (scenario: StandardScenario) => {
    signInAs(scenario.user?.one?.id);
    const original = (await deleteUser({
      id: scenario.user?.one?.id ?? '',
    })) as User;
    const result = await user({ id: original.id });

    expect(result).toEqual(null);
  });
});
