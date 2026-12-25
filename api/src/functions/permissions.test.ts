import type {
  APIGatewayProxyEvent,
  APIGatewayProxyResult,
  Context,
} from 'aws-lambda';

import { mockHttpEvent } from '@redwoodjs/testing/api';

import { handler as auth } from 'src/functions/auth';
import { handler as graphql } from 'src/functions/graphql';
import { db } from 'src/lib/db';

// These tests go through the same two functions that the browser calls: they
// sign up, keep the session cookie, and send GraphQL requests with it.

const FORBIDDEN = "You don't have permission to do that.";

type Person = {
  id: string;
  email: string;
  send: (
    query: string,
    variables?: Record<string, unknown>,
  ) => Promise<{
    data: Record<string, any> | null; // eslint-disable-line @typescript-eslint/no-explicit-any
    errors?: { message: string }[];
  }>;
};

const post = (path: string, body: unknown, headers = {}) =>
  mockHttpEvent({
    httpMethod: 'POST',
    path,
    headers: { 'content-type': 'application/json', ...headers },
    payload: body as Record<string, unknown>,
  }) as unknown as APIGatewayProxyEvent;

async function signUp(name: string): Promise<Person> {
  const email = `${name}@example.com`;
  const response = (await auth(
    post('/auth', { method: 'signup', username: email, password: 'made-up' }),
    {} as Context,
  )) as APIGatewayProxyResult;
  const cookie = (response.multiValueHeaders?.['Set-Cookie'] ?? [])
    .map((value) => String(value).split(';')[0])
    .join('; ');
  const user = await db.user.update({ where: { email }, data: { name } });

  return {
    id: user.id,
    email,
    send: async (query, variables = {}) => {
      const result = await graphql(
        post(
          '/graphql',
          { query, variables },
          { cookie, 'auth-provider': 'dbAuth', authorization: 'Bearer dbAuth' },
        ),
        {} as Context,
      );
      return JSON.parse(result.body);
    },
  };
}

/** Olive books a court and plays with Gus. Sam has an account and nothing else. */
async function setUp() {
  const olive = await signUp('Olive');
  const gus = await signUp('Gus');
  const sam = await signUp('Sam');

  const court = await db.courtLocation.create({
    data: { name: 'Made-up Park', addedById: olive.id },
  });
  const reservation = await db.reservation.create({
    data: {
      beginTimestamp: '2030-01-01T10:00:00Z',
      endTimestamp: '2030-01-01T11:00:00Z',
      courtLocationId: court.id,
      byUserId: olive.id,
    },
  });
  const schedule = await db.schedule.create({
    data: {
      beginTimestamp: '2030-01-01T10:00:00Z',
      reservationId: reservation.id,
      createdByUserId: olive.id,
    },
  });
  const [oliveIsIn, gusIsIn] = await Promise.all([
    db.confirmation.create({
      data: {
        scheduleId: schedule.id,
        playerId: olive.id,
        status: 'confirmed',
      },
    }),
    db.confirmation.create({
      data: { scheduleId: schedule.id, playerId: gus.id, status: 'invited' },
    }),
  ]);
  return {
    olive,
    gus,
    sam,
    court,
    reservation,
    schedule,
    oliveIsIn,
    gusIsIn,
  };
}

const DELETE = {
  user: 'mutation ($id: ID!) { deleteUser(id: $id) { id } }',
  court: 'mutation ($id: String!) { deleteCourtLocation(id: $id) { id } }',
  reservation: 'mutation ($id: ID!) { deleteReservation(id: $id) { id } }',
  schedule: 'mutation ($id: ID!) { deleteSchedule(id: $id) { id } }',
  confirmation: 'mutation ($id: ID!) { deleteConfirmation(id: $id) { id } }',
};

const UPDATE = {
  user: 'mutation ($id: ID!, $input: UpdateUserInput!) { updateUser(id: $id, input: $input) { id name } }',
  court:
    'mutation ($id: String!, $input: UpdateCourtLocationInput!) { updateCourtLocation(id: $id, input: $input) { id name } }',
  reservation:
    'mutation ($id: ID!, $input: UpdateReservationInput!) { updateReservation(id: $id, input: $input) { id } }',
  schedule:
    'mutation ($id: ID!, $input: UpdateScheduleInput!) { updateSchedule(id: $id, input: $input) { id } }',
  confirmation:
    'mutation ($id: ID!, $input: UpdateConfirmationInput!) { updateConfirmation(id: $id, input: $input) { id status } }',
};

// The same fields that the schedule page asks for.
const SCHEDULE_PAGE = `
  query ($id: ID!) {
    schedule(id: $id) {
      id
      beginTimestamp
      reservation { id beginTimestamp endTimestamp courtLocation { id name } byUser { id name } }
      createdByUser { id name }
      confirmations { id player { id name } status }
    }
  }
`;

const RESERVATION_PAGE = `
  query ($id: ID!) {
    reservation(id: $id) {
      id beginTimestamp endTimestamp courtLocation { id name } byUser { id name }
    }
  }
`;

beforeAll(() => {
  process.env.SESSION_SECRET ??= 'only-for-tests-only-for-tests-only-for-tests';
});

describe('people who play together', () => {
  scenario('see the schedule with the names of all players', async () => {
    const { olive, gus, schedule, court } = await setUp();
    for (const person of [olive, gus]) {
      const { data, errors } = await person.send(SCHEDULE_PAGE, {
        id: schedule.id,
      });
      expect(errors).toBeUndefined();
      expect(data?.schedule.createdByUser.name).toEqual('Olive');
      expect(data?.schedule.reservation.courtLocation.name).toEqual(court.name);
      expect(
        data?.schedule.confirmations
          .map((c: { player: { name: string } }) => c.player.name)
          .sort(),
      ).toEqual(['Gus', 'Olive']);
    }
  });

  scenario('see the reservation', async () => {
    const { gus, reservation } = await setUp();
    const { data } = await gus.send(RESERVATION_PAGE, { id: reservation.id });
    expect(data?.reservation.byUser.name).toEqual('Olive');
  });

  scenario('see their own email address and no one else’s', async () => {
    const { gus, schedule } = await setUp();
    const { data } = await gus.send(
      `query ($id: ID!) { schedule(id: $id) {
        createdByUser { email }
        confirmations { player { name email } }
      } }`,
      { id: schedule.id },
    );
    expect(data?.schedule.createdByUser.email).toBeNull();
    const emails = Object.fromEntries(
      data?.schedule.confirmations.map(
        (c: { player: { name: string; email: string | null } }) => [
          c.player.name,
          c.player.email,
        ],
      ),
    );
    expect(emails).toEqual({ Olive: null, Gus: gus.email });
  });

  scenario('do not see each other’s other plans', async () => {
    const { olive, gus, schedule } = await setUp();
    await db.schedule.create({
      data: {
        beginTimestamp: '2030-02-01T10:00:00Z',
        createdByUserId: olive.id,
        confirmations: { create: { playerId: olive.id, status: 'confirmed' } },
      },
    });
    const query = `query ($id: ID!) { user(id: $id) {
      createdSchedules { id } schedules { id } confirmations { scheduleId } reservations { id }
    } }`;
    const seenByGus = (await gus.send(query, { id: olive.id })).data?.user;
    expect(seenByGus.createdSchedules).toEqual([{ id: schedule.id }]);
    expect(seenByGus.schedules).toEqual([{ id: schedule.id }]);
    expect(seenByGus.confirmations).toEqual([{ scheduleId: schedule.id }]);

    const seenByOlive = (await olive.send(query, { id: olive.id })).data?.user;
    expect(seenByOlive.createdSchedules).toHaveLength(2);
    expect(seenByOlive.schedules).toHaveLength(2);
    expect(seenByOlive.confirmations).toHaveLength(2);
    expect(seenByOlive.reservations).toHaveLength(1);
  });

  scenario('a player answers and leaves, but only for themselves', async () => {
    const { gus, oliveIsIn, gusIsIn } = await setUp();
    const answer = await gus.send(UPDATE.confirmation, {
      id: gusIsIn.id,
      input: { status: 'confirmed' },
    });
    expect(answer.data?.updateConfirmation.status).toEqual('confirmed');

    const change = await gus.send(UPDATE.confirmation, {
      id: oliveIsIn.id,
      input: { status: 'invited' },
    });
    expect(change.errors?.[0]?.message).toEqual(FORBIDDEN);
    const remove = await gus.send(DELETE.confirmation, { id: oliveIsIn.id });
    expect(remove.errors?.[0]?.message).toEqual(FORBIDDEN);
    expect(await db.confirmation.count()).toEqual(2);

    await gus.send(DELETE.confirmation, { id: gusIsIn.id });
    expect(await db.confirmation.count()).toEqual(1);
  });

  scenario('a player does not change the schedule or reservation', async () => {
    const { gus, schedule, reservation } = await setUp();
    const input = { beginTimestamp: '2031-01-01T10:00:00Z' };
    const results = [
      await gus.send(UPDATE.schedule, { id: schedule.id, input }),
      await gus.send(DELETE.schedule, { id: schedule.id }),
      await gus.send(UPDATE.reservation, { id: reservation.id, input }),
      await gus.send(DELETE.reservation, { id: reservation.id }),
    ];
    for (const result of results)
      expect(result.errors?.[0]?.message).toEqual(FORBIDDEN);
    expect(await db.schedule.findFirst()).toEqual(schedule);
    expect(await db.reservation.findFirst()).toEqual(reservation);
    expect(await db.confirmation.count()).toEqual(2);
  });

  scenario('the person who made a schedule can remove a player', async () => {
    const { olive, gusIsIn } = await setUp();
    const { errors } = await olive.send(DELETE.confirmation, {
      id: gusIsIn.id,
    });
    expect(errors).toBeUndefined();
    expect(await db.confirmation.count()).toEqual(1);
  });
});

describe('someone who does not take part', () => {
  scenario('does not see the schedule or the reservation', async () => {
    const { sam, schedule, reservation, court, gusIsIn } = await setUp();
    const { data } = await sam.send(
      `query ($schedule: ID!, $reservation: ID!, $confirmation: ID!, $court: String!) {
        schedule(id: $schedule) { id }
        reservation(id: $reservation) { id }
        confirmation(id: $confirmation) { id }
        confirmations { id }
        courtLocation(id: $court) { name reservations { id } }
      }`,
      {
        schedule: schedule.id,
        reservation: reservation.id,
        confirmation: gusIsIn.id,
        court: court.id,
      },
    );
    expect(data).toEqual({
      schedule: null,
      reservation: null,
      confirmation: null,
      confirmations: [],
      courtLocation: { name: court.name, reservations: [] },
    });
  });

  scenario('sees who added a court, without the email address', async () => {
    const { sam } = await setUp();
    const { data } = await sam.send(
      '{ courtLocations { addedBy { name email reservations { id } createdSchedules { id } } } }',
    );
    expect(data?.courtLocations).toEqual([
      {
        addedBy: {
          name: 'Olive',
          email: null,
          reservations: [],
          createdSchedules: [],
        },
      },
    ]);
  });

  scenario('has no list of all accounts', async () => {
    const { sam } = await setUp();
    const { data } = await sam.send('{ users { id email } }');
    expect(data?.users).toBeUndefined();
  });

  scenario('cannot open a schedule through the reservation list', async () => {
    const { sam, schedule } = await setUp();
    const { data, errors } = await sam.send(
      'query ($id: ID) { openReservations(fromScheduleSearch: $id) { id } }',
      { id: schedule.id },
    );
    expect(data?.openReservations ?? []).toEqual([]);
    expect(errors?.[0]?.message).toEqual(FORBIDDEN);
  });

  scenario('cannot join, or move into, a schedule', async () => {
    const { sam, schedule } = await setUp();
    const join = await sam.send(
      'mutation ($input: CreateConfirmationInput!) { createConfirmation(input: $input) { id } }',
      { input: { scheduleId: schedule.id } },
    );
    expect(join.errors?.[0]?.message).toEqual(FORBIDDEN);

    const own = await db.schedule.create({
      data: {
        beginTimestamp: '2030-03-01T10:00:00Z',
        createdByUserId: sam.id,
        confirmations: { create: { playerId: sam.id, status: 'confirmed' } },
      },
      include: { confirmations: true },
    });
    const move = await sam.send(UPDATE.confirmation, {
      id: own.confirmations[0]?.id,
      input: { scheduleId: schedule.id },
    });
    expect(move.errors?.[0]?.message).toEqual(FORBIDDEN);
    expect(
      await db.confirmation.count({ where: { scheduleId: schedule.id } }),
    ).toEqual(2);
  });

  scenario('cannot attach another person’s reservation', async () => {
    const { sam, reservation } = await setUp();
    const input = {
      beginTimestamp: '2030-01-01T10:00:00Z',
      reservationId: reservation.id,
    };
    const create = await sam.send(
      'mutation ($input: CreateScheduleInput!) { createSchedule(input: $input) { id } }',
      { input },
    );
    expect(create.errors?.[0]?.message).toEqual(FORBIDDEN);

    const own = await db.schedule.create({
      data: { beginTimestamp: input.beginTimestamp, createdByUserId: sam.id },
    });
    const update = await sam.send(UPDATE.schedule, { id: own.id, input });
    expect(update.errors?.[0]?.message).toEqual(FORBIDDEN);
    expect(
      await db.schedule.count({ where: { reservationId: reservation.id } }),
    ).toEqual(1);
  });

  scenario('changes and deletes nothing', async () => {
    const { olive, sam, ...records } = await setUp();
    const time = { beginTimestamp: '2031-01-01T10:00:00Z' };
    const results = [
      await sam.send(UPDATE.user, { id: olive.id, input: { name: 'X' } }),
      await sam.send(DELETE.user, { id: olive.id }),
      await sam.send(UPDATE.court, {
        id: records.court.id,
        input: { name: 'X' },
      }),
      await sam.send(DELETE.court, { id: records.court.id }),
      await sam.send(UPDATE.reservation, {
        id: records.reservation.id,
        input: time,
      }),
      await sam.send(DELETE.reservation, { id: records.reservation.id }),
      await sam.send(UPDATE.schedule, { id: records.schedule.id, input: time }),
      await sam.send(DELETE.schedule, { id: records.schedule.id }),
      await sam.send(UPDATE.confirmation, {
        id: records.gusIsIn.id,
        input: { status: 'confirmed' },
      }),
      await sam.send(DELETE.confirmation, { id: records.gusIsIn.id }),
    ];
    for (const result of results)
      expect(result.errors?.[0]?.message).toEqual(FORBIDDEN);

    expect(await db.user.findUnique({ where: { id: olive.id } })).toMatchObject(
      { name: 'Olive', email: olive.email },
    );
    expect(await db.courtLocation.findFirst()).toEqual(records.court);
    expect(await db.reservation.findFirst()).toEqual(records.reservation);
    expect(await db.schedule.findFirst()).toEqual(records.schedule);
    expect(await db.confirmation.count()).toEqual(2);
  });
});

describe('the owner of a record', () => {
  scenario('changes and deletes it', async () => {
    const { olive, court, reservation, schedule } = await setUp();
    const time = { beginTimestamp: '2031-01-01T10:00:00Z' };
    const results = [
      await olive.send(UPDATE.user, {
        id: olive.id,
        input: { name: 'Olivia' },
      }),
      await olive.send(UPDATE.court, {
        id: court.id,
        input: { name: 'New name' },
      }),
      await olive.send(UPDATE.reservation, { id: reservation.id, input: time }),
      // The form sends the reservation again when it saves a new time.
      await olive.send(UPDATE.schedule, {
        id: schedule.id,
        input: { ...time, reservationId: reservation.id },
      }),
      await olive.send(DELETE.schedule, { id: schedule.id }),
      await olive.send(DELETE.reservation, { id: reservation.id }),
      await olive.send(DELETE.court, { id: court.id }),
      await olive.send(DELETE.user, { id: olive.id }),
    ];
    for (const result of results) expect(result.errors).toBeUndefined();
    expect(await db.schedule.count()).toEqual(0);
    expect(await db.reservation.count()).toEqual(0);
    expect(await db.courtLocation.count()).toEqual(0);
    expect(await db.user.count()).toEqual(2);
  });

  scenario('makes a reservation, which also makes its schedule', async () => {
    const { sam, court } = await setUp();
    const { data } = await sam.send(
      `mutation ($input: CreateReservationInput!) {
        createReservation(input: $input) { id schedules { confirmations { status player { name } } } }
      }`,
      {
        input: {
          beginTimestamp: '2030-05-01T10:00:00Z',
          endTimestamp: '2030-05-01T11:00:00Z',
          courtLocationId: court.id,
        },
      },
    );
    expect(data?.createReservation.schedules).toEqual([
      {
        confirmations: [{ status: 'confirmed', player: { name: 'Sam' } }],
      },
    ]);
  });
});
