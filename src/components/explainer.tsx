import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Format, Player } from "../../lib/places.ts";
import { SmallCourt } from "./small-court.tsx";

type Kind = {
  name: string;
  line: string;
  game: string;
  format: Format;
  /** How many play. The person who looks has the first place. */
  size: number;
  /** One chat with each person, in place of groups. */
  direct?: boolean;
  chats: string[];
  /** Who says yes in which chat, in this order. The last one gets no place. */
  answers: { chat: number; name: string }[];
};

const kinds: Kind[] = [
  {
    name: "Pickup",
    line: "Invite all your groups with one link. First come, first served, with a waitlist.",
    game: "Doubles",
    format: "doubles",
    size: 4,
    chats: ["Park regulars", "Old teammates", "Work tennis"],
    answers: [
      { chat: 1, name: "Olive" },
      { chat: 0, name: "Bo" },
      { chat: 2, name: "Ana" },
      { chat: 1, name: "Zoe" },
    ],
  },
  {
    name: "Flex league",
    line: "Send your open time to everyone you still have to play. The first to say yes gets it.",
    game: "Singles",
    format: "singles",
    size: 2,
    direct: true,
    chats: ["Gus", "Priya", "Sam"],
    answers: [
      { chat: 1, name: "Priya" },
      { chat: 2, name: "Sam" },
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

/** What the picture shows: the links in the chats, how many said yes, and how many of those got to the court. */
type Frame = { links: boolean; said: number; seated: number };

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Moves a part of the picture from the middle of one element to the middle of another. A lift makes it an arc. */
async function fly(picture: Element, part: Element, from: Element, to: Element, ms: number, lift: number) {
  const { left, top } = picture.getBoundingClientRect();
  const middle = (element: Element) => {
    const box = element.getBoundingClientRect();
    return { x: box.left + box.width / 2 - left, y: box.top + box.height / 2 - top };
  };
  const [a, b] = [middle(from), middle(to)];
  const at = (x: number, y: number, easing = "linear") => ({
    transform: `translate(${x}px, ${y}px)`,
    opacity: 1,
    easing,
  });
  const steps = [
    at(a.x, a.y, lift ? "ease-out" : "linear"),
    at((a.x + b.x) / 2, (a.y + b.y) / 2 - lift, lift ? "ease-in" : "linear"),
    at(b.x, b.y),
  ];
  // Stops early when the person leaves the page.
  await part.animate(steps, { duration: ms }).finished.catch(() => {});
}

/**
 * One link goes from the court into every chat. Each yes sends a ball to the next place, and the last one
 * waits. Without scripts, it shows only how it ends.
 * For someone who wants less motion, the links just appear. The ball still moves, in a straight line,
 * because it shows which yes fills which place.
 */
function Picture({ kind, onEnd, onSwipe }: { kind: Kind; onEnd: () => void; onSwipe: (by: 1 | -1) => void }) {
  const { game, format, size, direct, chats, answers } = kind;
  const box = useRef<HTMLDivElement>(null);
  const paused = useRef(false);
  const pressedAt = useRef(0);
  const [{ links, said, seated }, setFrame] = useState<Frame>({
    links: true,
    said: answers.length,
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
      const court = picture.querySelector("svg")!;
      const ball = picture.querySelector("[data-ball]")!;
      const flying = picture.querySelectorAll("[data-flying-link]");
      while (isOn()) {
        setFrame({ links: false, said: 0, seated: 0 });
        if (!(await rest(1000))) return;
        if (!isCalm) {
          const landings = [...picture.querySelectorAll("[data-link]")];
          await Promise.all(landings.map((link, each) => fly(picture, flying[each]!, court, link, 650, 18)));
          if (!isOn()) return;
        }
        setFrame({ links: true, said: 0, seated: 0 });
        if (!(await rest(700))) return;

        for (const each of answers.keys()) {
          setFrame({ links: true, said: each + 1, seated: each });
          if (!(await rest(250))) return;
          const place = each + 1 < size ? court.querySelectorAll("rect")[each + 1]! : court;
          const yes = picture.querySelector(`[data-answer="${each}"]`)!;
          await fly(picture, ball, yes, place, 550, isCalm ? 0 : 26);
          if (!isOn()) return;
          setFrame({ links: true, said: each + 1, seated: each + 1 });
          // Longer than from a yes to its place. If not, the place seems to belong to the next yes.
          if (!(await rest(each + 1 === answers.length ? 2600 : each % 2 ? 1000 : 1300))) return;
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
  }, [answers, size]);

  const last = answers.at(-1)!.name;
  const playing = Math.min(1 + seated, size);
  const players = ["You", ...answers.slice(0, seated).map(({ name }) => name)].map((name): Player => ({
    name,
    me: name === "You",
    status: "confirmed",
  }));
  return (
    <div
      ref={box}
      role="img"
      aria-label={`One link goes to ${chats.join(", ")}. The first to say yes play, and ${last} is on the waitlist.`}
      // A swipe opens another kind. A tap stops the picture, and the next one lets it go on.
      onPointerDown={({ clientX }) => (pressedAt.current = clientX)}
      onPointerUp={({ clientX }) => {
        const moved = clientX - pressedAt.current;
        if (Math.abs(moved) > 40) onSwipe(moved < 0 ? 1 : -1);
        else paused.current = !paused.current;
      }}
      className="relative mx-auto max-w-md touch-pan-y select-none"
    >
      <div className="grid grid-cols-3 gap-2 text-left text-[0.9375rem] leading-5">
        {chats.map((chat, each) => (
          <div
            key={chat}
            className={`flex min-w-0 flex-col items-start gap-2 rounded-xl border border-current/25 px-2 py-2.5 ${
              direct ? "min-h-34" : "min-h-44"
            }`}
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
              className={`w-full rounded-lg rounded-br-xs bg-green-800/15 px-2 py-1.5 font-semibold text-green-900 underline underline-offset-4 transition-opacity dark:bg-green-300/20 dark:text-green-200 ${
                links ? "" : "opacity-0"
              }`}
            >
              Thu 6:30
            </span>
            {answers.map(
              (answer, order) =>
                answer.chat === each && (
                  <span
                    key={order}
                    data-answer={order}
                    className={`rounded-lg rounded-bl-xs border border-current/25 px-2 py-1 font-medium whitespace-nowrap transition ${
                      order < said ? "" : "scale-75 opacity-0 motion-reduce:scale-100"
                    }`}
                  >
                    {direct ? "I’m in" : `${answer.name}’s in`}
                  </span>
                ),
            )}
          </div>
        ))}
      </div>
      <div className="mt-9 flex flex-col items-center gap-2 text-lg font-semibold">
        <SmallCourt court={{ kind: "booked" }} format={format} players={players} className="w-28" />
        <p>
          {seated >= size
            ? `Full. ${last}’s on the waitlist`
            : playing === size
              ? "Full"
              : `${game}: ${playing} of ${size}`}
        </p>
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
