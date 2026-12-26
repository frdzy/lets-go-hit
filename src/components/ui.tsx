import { useHydrated } from "@tanstack/react-router";
import type { ComponentProps, ReactNode } from "react";
import { toFieldValue } from "./time.tsx";

export const button =
  "inline-block rounded-md bg-green-800 px-4 py-2 font-medium text-white dark:bg-green-300 dark:text-neutral-950";
export const plainButton = "inline-block rounded-md border border-current/25 px-4 py-2 font-medium";
export const link = "underline underline-offset-4";

const field = "w-full rounded-md border border-current/25 bg-transparent px-3 py-2";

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
export function TimeField({ label, name, at }: FieldProps & { at?: Date }) {
  const hydrated = useHydrated();
  return (
    <Label text={label}>
      <input
        key={String(hydrated)}
        type="datetime-local"
        name={name}
        required
        className={field}
        defaultValue={hydrated && at ? toFieldValue(at) : ""}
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
