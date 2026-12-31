import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Format, Player } from "../../lib/places.ts";
import { SmallCourt } from "./small-court.tsx";

type Kind = {
  name: string;
  line: string;
  /** What the person does, then what the others do. */
  steps: [string, string];
  game: string;
  format: Format;
  /** When the person has a court. One link offers all of them. */
  courts: string[];
  /** What the link says in a chat. */
  link: string;
  /** How many play. The person who looks has the first place. */
  size: number;
  /** One chat with each person, in place of groups. */
  direct?: boolean;
  chats: string[];
  /** Who presses the link in which chat, and which court they take, in this order. They fill all courts. */
  answers: { chat: number; court: number; name: string }[];
};

const kinds: Kind[] = [
  {
    name: "Pickup",
    line: "Invite all your groups with one link. First come, first served.",
    steps: ["Invite to your court slot", "Join until the court is filled"],
    game: "Doubles",
    format: "doubles",
    courts: ["Thu 6:30"],
    link: "Thu 6:30",
    size: 4,
    chats: ["Park regulars", "Old teammates", "Work tennis"],
    answers: [
      { chat: 1, court: 0, name: "Olive" },
      { chat: 0, court: 0, name: "Bo" },
      { chat: 2, court: 0, name: "Ana" },
    ],
  },
  {
    name: "Flex league",
    line: "Send all your open courts in one link. Each opponent takes the first time that works.",
    steps: ["Invite to your open courts", "Join until they’re all filled"],
    game: "Singles",
    format: "singles",
    courts: ["Tue 7:00", "Thu 6:30", "Sat 9:00"],
    link: "3 open courts",
    size: 2,
    direct: true,
    chats: ["Gus", "Priya", "Sam"],
    answers: [
      { chat: 1, court: 1, name: "Priya" },
      { chat: 2, court: 2, name: "Sam" },
      { chat: 0, court: 0, name: "Gus" },
    ],
  },
];

/** What the app does, as a picture that moves, for people who are signed out. */
export function Explainer() {
  const [index, setIndex] = useState(0);
  // Goes on to the next kind by itself until the person chooses one.
  const [chosen, setChosen] = useState(false);
  const show = (next: number) => setIndex((next + kinds.length) % kinds.length);
  const choose = (next: number) => {
    setChosen(true);
    show(next);
  };
  const kind = kinds[index]!;
  return (
    <div className="space-y-4">
      <div
        role="group"
        aria-label="Type of game"
        className="inline-flex gap-1 rounded-lg border border-current/25 p-1"
      >
        {kinds.map(({ name }, each) => (
          <button
            key={name}
            type="button"
            aria-pressed={each === index}
            onClick={() => choose(each)}
            className="rounded-md px-3 py-2 font-medium active:opacity-75 aria-pressed:bg-green-800/15 aria-pressed:text-green-900 dark:aria-pressed:bg-green-300/20 dark:aria-pressed:text-green-200"
          >
            {name}
          </button>
        ))}
      </div>
      <p className="min-h-14 text-lg leading-7">{kind.line}</p>
      <Picture
        key={kind.name}
        kind={kind}
        onEnd={() => chosen || show(index + 1)}
        onSwipe={(by) => choose(index + by)}
      />
    </div>
  );
}

/** What the picture shows. The courts are in the app, and the links are in the chats. */
type Frame = {
  courts: boolean;
  links: boolean;
  /** The answer whose link is pressed now. */
  tapped: number | null;
  /** How many of the answers have their place. */
  seated: number;
};

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Moves a part of the picture from the middle of one element to the middle of another. */
async function fly(picture: Element, part: Element, from: Element, to: Element, ms: number) {
  const { left, top } = picture.getBoundingClientRect();
  const at = (element: Element) => {
    const box = element.getBoundingClientRect();
    const [x, y] = [box.left + box.width / 2 - left, box.top + box.height / 2 - top];
    return { transform: `translate(${x}px, ${y}px)`, opacity: 1 };
  };
  // Stops early when the person leaves the page.
  await part.animate([at(from), at(to)], { duration: ms, easing: "ease-in-out" }).finished.catch(() => {});
}

/** Those who play on one court once this many people have pressed the link. */
const playersOn = ({ answers }: Kind, court: number, seated: number) =>
  ["You", ...answers.slice(0, seated).flatMap((answer) => (answer.court === court ? answer.name : []))].map(
    (name): Player => ({ name, me: name === "You", status: "confirmed" }),
  );

/**
 * The court begins in the app. One link goes out to every chat. Then each press on the link sends a ball
 * back into the app, to the next place, until the court is filled. Without scripts, it shows only how it ends.
 * For someone who wants less motion, the court and the links just appear. The ball still moves, because it
 * shows that a press in a chat fills a place in the app.
 */
function Picture({ kind, onEnd, onSwipe }: { kind: Kind; onEnd: () => void; onSwipe: (by: 1 | -1) => void }) {
  const { steps, game, format, size, direct, courts, link, chats, answers } = kind;
  const box = useRef<HTMLDivElement>(null);
  const paused = useRef(false);
  const pressedAt = useRef(0);
  const [{ courts: hasCourts, links, tapped, seated }, setFrame] = useState<Frame>({
    courts: true,
    links: true,
    tapped: null,
    seated: answers.length,
  });
  const end = useEffectEvent(onEnd);

  useEffect(() => {
    const picture = box.current;
    if (!picture) return;
    const isCalm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let run = 0;

    async function play(picture: Element) {
      const mine = ++run;
      const isOn = () => run === mine;
      /** False when the picture went out of sight meanwhile. */
      const rest = async (ms: number) => {
        await wait(ms);
        while (paused.current && isOn()) await wait(150);
        return isOn();
      };
      const app = picture.querySelector("[data-app]")!;
      const places = [...picture.querySelectorAll("svg")].map((court) => court.querySelectorAll("rect"));
      const ball = picture.querySelector("[data-ball]")!;
      const flying = picture.querySelectorAll("[data-flying-link]");
      const landings = picture.querySelectorAll("[data-link]");
      while (isOn()) {
        const start: Frame = { courts: false, links: false, tapped: null, seated: 0 };
        setFrame(start);
        if (!(await rest(700))) return;
        setFrame({ ...start, courts: true });
        if (!(await rest(1200))) return;
        if (!isCalm) {
          await Promise.all([...landings].map((link, each) => fly(picture, flying[each]!, app, link, 750)));
          if (!isOn()) return;
        }
        const sent: Frame = { ...start, courts: true, links: true };
        setFrame(sent);
        if (!(await rest(1300))) return;

        for (const [each, { chat, court }] of answers.entries()) {
          setFrame({ ...sent, tapped: each, seated: each });
          if (!(await rest(300))) return;
          const place = places[court]![playersOn(kind, court, each).length]!;
          await fly(picture, ball, landings[chat]!, place, 600);
          if (!isOn()) return;
          setFrame({ ...sent, seated: each + 1 });
          // Longer than from a press to its place. If not, the place seems to belong to the next press.
          if (!(await rest(each + 1 === answers.length ? 2600 : 1100))) return;
        }
        end();
      }
    }

    // Moves only while someone can see it.
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.at(-1)?.isIntersecting) void play(picture);
        else run++;
      },
      { threshold: 0.4 },
    );
    observer.observe(picture);
    return () => {
      run++;
      observer.disconnect();
    };
  }, [kind, answers]);

  // The first step ends when someone presses the link.
  const step = tapped === null && seated === 0 ? 0 : 1;
  const on = courts.map((_, court) => playersOn(kind, court, seated));
  const open = on.filter((players) => players.length < size).length;
  const [only] = on;
  return (
    <div
      ref={box}
      role="img"
      aria-label={`In Got a Court, you ${steps[0].toLowerCase()}. One link goes to your chats: ${chats.join(", ")}. They ${steps[1].toLowerCase()}.`}
      // A swipe opens another kind. A tap stops the picture, and the next one lets it go on.
      onPointerDown={({ clientX }) => (pressedAt.current = clientX)}
      onPointerUp={({ clientX }) => {
        const moved = clientX - pressedAt.current;
        if (Math.abs(moved) > 40) onSwipe(moved < 0 ? 1 : -1);
        else paused.current = !paused.current;
      }}
      className="relative mx-auto max-w-md touch-pan-y text-[0.9375rem] leading-5 select-none"
    >
      <div className="mb-3 flex items-center justify-center gap-1.5">
        <p data-step className="mr-1 text-lg leading-7 font-semibold">
          {steps[step]}
        </p>
        {steps.map((name, each) => (
          <span
            key={name}
            className={`grid size-6 shrink-0 place-items-center rounded-full border text-sm font-semibold ${
              each === step
                ? "border-green-800 bg-green-800/15 text-green-900 dark:border-green-300 dark:bg-green-300/20 dark:text-green-200"
                : "border-current/25"
            }`}
          >
            {each + 1}
          </span>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border-2 border-green-800 text-left dark:border-green-300">
        <p className="flex items-center gap-2 bg-green-800/15 px-3 py-1.5 font-semibold text-green-900 dark:bg-green-300/20 dark:text-green-200">
          <img src="/logo.svg" alt="" className="size-5" />
          Got a Court
        </p>
        <div data-app className={`min-h-27 px-4 py-3 transition-opacity ${hasCourts ? "" : "opacity-0"}`}>
          {courts.length === 1 ? (
            <div className="flex items-center gap-4">
              <SmallCourt court={{ kind: "booked" }} format={format} players={only!} className="w-26" />
              <div className="min-w-0">
                <p className="font-semibold">{courts[0]}</p>
                <p data-game>{open ? `${game}: ${only!.length} of ${size}` : "Ready to play!"}</p>
                <p>{only!.map(({ name }) => name).join(", ")}</p>
              </div>
            </div>
          ) : (
            <div className="space-y-3 text-center">
              <div className="grid grid-cols-3 gap-2">
                {courts.map((time, court) => (
                  <div key={time} className="space-y-1.5">
                    <p className="font-semibold">{time}</p>
                    <SmallCourt
                      court={{ kind: "booked" }}
                      format={format}
                      players={on[court]!}
                      className="mx-auto w-17"
                    />
                    <p>{on[court]!.length < size ? "Open" : on[court]!.map(({ name }) => name).join(", ")}</p>
                  </div>
                ))}
              </div>
              <p data-game className="font-semibold">
                {open ? `${open} of ${courts.length} open` : "Ready to play!"}
              </p>
            </div>
          )}
        </div>
      </div>

      <p className="mt-6 mb-2 text-left font-semibold">Your chats</p>
      <div className="grid grid-cols-3 gap-2 text-left">
        {chats.map((chat, each) => (
          <div
            key={chat}
            className="flex min-w-0 flex-col items-start gap-2 rounded-xl border border-current/25 px-2 py-2.5"
          >
            {direct ? (
              <span className="flex items-center gap-2 font-semibold">
                <span className="grid size-7 place-items-center rounded-full bg-neutral-950 text-sm text-white dark:bg-neutral-50 dark:text-neutral-950">
                  {chat[0]}
                </span>
                {chat}
              </span>
            ) : (
              <span className="min-h-10 font-semibold">{chat}</span>
            )}
            <span
              data-link
              className={`w-full rounded-lg rounded-br-xs px-2 py-1.5 font-semibold underline underline-offset-4 transition ${
                links ? "" : "opacity-0"
              } ${
                tapped !== null && answers[tapped]!.chat === each
                  ? "bg-green-800 text-white dark:bg-green-300 dark:text-neutral-950"
                  : "bg-green-800/15 text-green-900 dark:bg-green-300/20 dark:text-green-200"
              }`}
            >
              {link}
            </span>
          </div>
        ))}
      </div>
      {chats.map((chat) => (
        <span
          key={chat}
          data-flying-link
          className="pointer-events-none absolute top-0 left-0 -mt-3 -ml-4.5 h-6 w-9 rounded-lg rounded-br-xs border-2 border-green-800 bg-green-100 opacity-0 dark:border-green-300 dark:bg-green-950"
        />
      ))}
      <span
        data-ball
        className="pointer-events-none absolute top-0 left-0 -mt-2 -ml-2 size-4 rounded-full border-2 border-green-800 bg-[#dcf052] opacity-0 dark:border-green-300"
      />
    </div>
  );
}
