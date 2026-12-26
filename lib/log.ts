/**
 * Writes each event as one line of JSON, for people and for agents.
 * Log what a person did and what failed. Never log who they are or what they typed:
 * the checks below are only a second guard.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

export type Fields = Record<string, unknown>;
type Level = 'info' | 'warn' | 'error';
type Sink = (line: string, level: string) => void;

const REMOVED = '[removed]';
const UNREADABLE = '[unreadable]';
const privateWords = new Set([
  'email',
  'password',
  'token',
  'secret',
  'cookie',
  'authorization',
  'code',
  'body',
  'form',
  'params',
]);

type State = { sink: Sink; requests: AsyncLocalStorage<string> };
const key = Symbol.for('app.log');

/** A framework can load this file more than once, for example for its start and for a page. All share this. */
const state = ((globalThis as { [key]?: State })[key] ??= {
  sink: (line, level) => console[level === 'info' ? 'log' : (level as 'warn' | 'error')](line),
  requests: new AsyncLocalStorage<string>(),
});

/** Sends the lines to another place, for example a file or a test. */
export function setSink(next: Sink) {
  state.sink = next;
}

/** Every event inside `work` gets this request ID. */
export function withRequest<T>(requestId: string, work: () => T): T {
  return state.requests.run(requestId, work);
}

/** "userEmail", "user_email" and "User-Emails" are all private. "statusCode" is not. */
function isPrivateName(name: string) {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u);
  return words.some((word, index) => {
    if (word === 'code' && ['status', 'error'].includes(words[index - 1] ?? '')) {
      return false;
    }
    return privateWords.has(word) || privateWords.has(word.replace(/s$/, ''));
  });
}

const address = /[\p{L}\p{N}._%+'-]{1,64}(?:@|%40)(?:[\p{L}\p{N}-]{1,63}\.){1,8}\p{L}{2,63}/giu;
const inAddressBar = /([?&#]([\w.-]{1,64})=)([^&#\s"'<>]+)/g;

const cleanText = (text: string) =>
  text
    .replace(inAddressBar, (all, start: string, name: string) =>
      isPrivateName(name) ? start + REMOVED : all,
    )
    .replace(address, '[email]');

type ErrorLike = { name?: unknown; message: string; stack?: unknown; code?: unknown; cause?: unknown };
const isErrorLike = (value: unknown): value is ErrorLike =>
  typeof value === 'object' && value !== null && typeof (value as ErrorLike).message === 'string';

/** Database errors put the values of a query after "params:", and a wrong value after a colon. */
function cleanMessage(message: string, code: unknown) {
  const text = message.replace(/(^|\n)[ \t]*params:[\s\S]*$/, '');
  const fromDatabase = typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code);
  return cleanText(fromDatabase ? text.replace(/: "[\s\S]*$/, `: "${REMOVED}"`) : text);
}

/** Only these properties. A database error keeps the person's data in others, such as `detail`. */
function cleanError(error: unknown, depth: number): Fields {
  if (!isErrorLike(error)) {
    return { message: typeof error === 'string' ? cleanText(error) : `Not an error: ${typeof error}` };
  }
  const { name, message, stack, code, cause } = error;
  const cleaned = cleanMessage(message, code);
  const result: Fields = { name: cleanText(String(name ?? 'Error')), message: cleaned };
  if (typeof stack === 'string') {
    // The part after the message holds only places in the code.
    const end = message === '' ? -1 : stack.indexOf(message);
    result.stack =
      end === -1
        ? cleanMessage(stack, code)
        : cleanText(stack.slice(0, end)) + cleaned + cleanText(stack.slice(end + message.length));
  }
  if (typeof code === 'string' || typeof code === 'number') {
    result.errorCode = cleanText(String(code));
  }
  if (cause !== undefined) {
    result.cause = depth > 5 ? UNREADABLE : cleanError(cause, depth + 1);
  }
  return result;
}

function clean(value: unknown, above: readonly unknown[]): unknown {
  switch (typeof value) {
    case 'string':
      return cleanText(value);
    case 'number':
    case 'boolean':
    case 'undefined':
      return value;
    case 'object':
      break;
    default:
      return UNREADABLE;
  }
  if (value === null) {
    return null;
  }
  if (above.includes(value) || above.length > 8) {
    return UNREADABLE;
  }
  try {
    if (value instanceof Error) {
      return cleanError(value, 0);
    }
    if (value instanceof Date) {
      return value.toISOString();
    }
    const inside = [...above, value];
    if (Array.isArray(value)) {
      return value.map((item) => clean(item, inside));
    }
    if (ArrayBuffer.isView(value) || value instanceof Map || value instanceof Set) {
      return UNREADABLE;
    }
    if (typeof (value as { toJSON?: unknown }).toJSON === 'function') {
      return clean((value as { toJSON: () => unknown }).toJSON(), inside);
    }
    return cleanFields(value as Fields, inside);
  } catch {
    return UNREADABLE;
  }
}

function cleanFields(fields: Fields, above: readonly unknown[] = []): Fields {
  const read = (key: string) => {
    try {
      return clean(fields[key], above);
    } catch {
      return UNREADABLE;
    }
  };
  return Object.fromEntries(
    Object.keys(fields).map((key) => [cleanText(key), isPrivateName(key) ? REMOVED : read(key)]),
  );
}

function write(level: Level, event: string, fields: Fields, extra: () => Fields = () => ({})) {
  const first = {
    time: new Date().toISOString(),
    level,
    event: cleanText(event),
    requestId: state.requests.getStore(),
  };
  try {
    // `first` comes twice: its keys lead the line, and no field can replace them.
    state.sink(JSON.stringify({ ...first, ...cleanFields(fields), ...extra(), ...first }), level);
  } catch {
    // A log that cannot be written must not stop the app. Say at least that something happened.
    try {
      state.sink(JSON.stringify({ ...first, note: UNREADABLE }), level);
    } catch {
      // The place that it writes to is broken.
    }
  }
}

export const log = {
  info: (event: string, fields: Fields = {}): void => write('info', event, fields),
  warn: (event: string, fields: Fields = {}): void => write('warn', event, fields),
  error: (event: string, error: unknown, fields: Fields = {}): void =>
    write('error', event, fields, () => ({ error: cleanError(error, 0) })),
};

/** Logs how a piece of work ended and how long it took. A failure is thrown again. */
export async function timed<T>(event: string, work: () => Promise<T>, fields: Fields = {}): Promise<T> {
  const start = performance.now();
  const done = (result: 'ok' | 'failed') => ({
    ...fields,
    result,
    durationMs: Math.round(performance.now() - start),
  });
  try {
    const value = await work();
    log.info(event, done('ok'));
    return value;
  } catch (error) {
    log.error(event, error, done('failed'));
    throw error;
  }
}
