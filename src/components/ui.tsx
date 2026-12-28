import { useHydrated } from "@tanstack/react-router";
import { createContext, use, type ComponentProps, type MouseEvent, type ReactNode } from "react";
import { toFieldValue } from "./time.tsx";

/*
 * One look for each meaning:
 * - filled with black (white in dark mode) or with a border: it does something
 * - underlined: it opens another page, or what the person can do about a player
 * - tinted green: the page or list that is open now, the choice that is on, or today
 */
const press = "active:opacity-75 disabled:cursor-default disabled:opacity-60";
export const button = `inline-block rounded-md bg-neutral-950 px-4 py-2 font-medium text-white dark:bg-neutral-50 dark:text-neutral-950 ${press}`;
export const plainButton = `inline-block rounded-md border border-current/25 px-4 py-2 font-medium ${press}`;
/**
 * Stays in place while the rest scrolls under it. Needs a `top`. Not on a low screen, such as a phone on
 * its side, where it would leave no room for the rest.
 */
export const pinned = "z-1 bg-white tall:sticky dark:bg-neutral-950";
export const link = "underline underline-offset-4";
export const tab =
  "rounded-md px-3 py-2 font-medium hover:bg-current/5 active:opacity-75 aria-[current=page]:bg-green-800/15 aria-[current=page]:text-green-900 dark:aria-[current=page]:bg-green-300/20 dark:aria-[current=page]:text-green-200";

const field = "w-full rounded-md border border-current/25 bg-transparent px-3 py-2";

const Spinner = ({ className }: { className: string }) => (
  <span
    aria-hidden
    className={`block animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:[animation-duration:4s] ${className}`}
  />
);

/** In place of what the server has not sent yet. */
export const Loading = () => (
  <div role="status" aria-label="Loading" className="py-12">
    <Spinner className="mx-auto size-8" />
  </div>
);

/** True while the server works on the form around it. */
export const Busy = createContext(false);

/** Shows a spinner and takes no second click while its form is busy. Keeps its size. */
export function SubmitButton({ className = button, children, ...props }: ComponentProps<"button">) {
  const busy = use(Busy);
  return (
    <button {...props} className={`relative ${className}`} disabled={busy} aria-busy={busy}>
      <span className={busy ? "opacity-0" : undefined}>{children}</span>
      {busy && <Spinner className="absolute inset-0 m-auto size-5" />}
    </button>
  );
}

export function Heading({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
      <h1 className="min-w-0 text-2xl font-semibold break-words">{title}</h1>
      {children}
    </div>
  );
}

function Label({ text, children }: { text: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block font-medium">{text}</span>
      {children}
    </label>
  );
}

type FieldProps = { label: string; name: string; required?: boolean };

export const TextField = ({
  label,
  ...props
}: FieldProps & { defaultValue?: string | null } & Omit<ComponentProps<"input">, "defaultValue">) => (
  <Label text={label}>
    <input className={field} {...props} defaultValue={props.defaultValue ?? ""} />
  </Label>
);

/** Fills in the time after the scripts load, because only the browser knows the time zone. */
export function TimeField({
  label,
  name,
  at,
  value = "",
  required = true,
}: FieldProps & {
  at?: Date | null;
  /** The person's own time, for a field without `at`. */
  value?: string;
}) {
  const hydrated = useHydrated();
  return (
    <Label text={label}>
      <input
        key={String(hydrated)}
        type="datetime-local"
        name={name}
        required={required}
        className={field}
        defaultValue={hydrated && at ? toFieldValue(at) : value}
      />
    </Label>
  );
}

export const SelectField = ({
  label,
  children,
  ...props
}: FieldProps & { defaultValue?: string; children: ReactNode }) => (
  <Label text={label}>
    <select className={`${field} dark:bg-neutral-950`} {...props}>
      {children}
    </select>
  </Label>
);

const choice = `${plainButton} flex-1 aria-pressed:bg-green-800/15 aria-pressed:text-green-900 dark:aria-pressed:bg-green-300/20 dark:aria-pressed:text-green-200`;

/** One of a few, all in sight. */
export const Choices = <T extends string>({
  label,
  value,
  options,
  onChoose,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChoose: (value: T, event: MouseEvent<HTMLButtonElement>) => void;
}) => (
  <div role="group" aria-label={label}>
    <span aria-hidden className="mb-1 block font-medium">
      {label}
    </span>
    <div className="flex flex-wrap gap-2">
      {options.map(([option, text]) => (
        <button
          key={option}
          type="button"
          aria-pressed={option === value}
          className={choice}
          onClick={(event) => onChoose(option, event)}
        >
          {text}
        </button>
      ))}
    </div>
  </div>
);

export const List = ({ children }: { children: ReactNode }) => (
  <ul className="divide-y divide-current/15 border-y border-current/15">{children}</ul>
);

/** Names and values, such as Address: 1 Road. Leaves out an empty value. */
export const Details = ({ rows }: { rows: [string, ReactNode][] }) => (
  <dl className="mb-8 divide-y divide-current/15 border-y border-current/15">
    {rows.map(
      ([name, value]) =>
        value && (
          <div key={name} className="grid gap-x-4 py-3 sm:grid-cols-[8rem_1fr]">
            <dt className="font-medium">{name}</dt>
            <dd className="min-w-0 break-words">{value}</dd>
          </div>
        ),
    )}
  </dl>
);

export const nameOr = (name: string | null) => name || "Unnamed";
