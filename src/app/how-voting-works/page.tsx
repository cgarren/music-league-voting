import type { Metadata } from "next";
import { BackToHomeLink } from "@/components/BackToHomeLink";

export const metadata: Metadata = {
  title: "How voting works · Music League Topic Voting",
  description:
    "How Music League topics are chosen across two in-app voting rounds and a final Zoom session.",
};

type RoundStep = {
  number: number;
  title: string;
  where: string;
  inApp: boolean;
  paragraphs: string[];
};

const ROUNDS: RoundStep[] = [
  {
    number: 1,
    title: "Round 1 — Pick 3 candidates",
    where: "In this app",
    inApp: true,
    paragraphs: [
      "Everyone votes anonymously on the submitted topic ideas, picking 3 favorites as candidates for the season. If you don’t see yours on the list, you can also suggest one of your own right from the ballot as one of your three picks.",
      "Topics only need a simple one-phrase description at this stage—duplicates can be combined and exact wording comes later. Any topic that receives at least one vote moves on to Round 2.",
    ],
  },
  {
    number: 2,
    title: "Round 2 — Spend 10 votes",
    where: "In this app",
    inApp: true,
    paragraphs: [
      "Like a normal week of Music League voting, each person gets 10 total votes to spread across the Round 1 finalists however they like—stack all 10 on a favorite or distribute them across several.",
      "Submitters stay hidden while voting is open so everyone votes on the idea itself. Once Round 2 closes, the top-voted topics win a spot in the season and the results page reveals who submitted each one.",
    ],
  },
  {
    number: 3,
    title: "Round 3 — Finalize wording & schedule",
    where: "Offline · Zoom",
    inApp: false,
    paragraphs: [
      "Whoever submitted a winning topic writes a preliminary prompt and subprompt to bring to the Zoom.",
      "Then on the Zoom call together as a group, we iron out the final wording and decide on round ordering, submission deadlines, and any other details for the season.",
    ],
  },
];

export default function HowVotingWorksPage() {
  return (
    <div className="mx-auto w-full max-w-2xl px-6 py-10">
      <header className="mb-8 text-center">
        <span className="rounded-full border border-[color:var(--color-accent)]/40 bg-[color:var(--color-accent)]/10 px-3 py-1 text-xs font-medium tracking-wide text-[color:var(--color-accent)]">
          Voting guide
        </span>
        <h1 className="mt-4 text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
          How voting works
        </h1>
        <p className="mt-2 text-pretty text-sm text-[color:var(--color-muted)]">
          Picking next season’s Music League prompts happens in three rounds: two
          anonymous voting rounds here in the app, followed by a group Zoom to
          finalize the details.
        </p>
      </header>

      <ol className="space-y-4">
        {ROUNDS.map((round) => (
          <li
            key={round.number}
            className="rounded-xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <span
                  aria-hidden
                  className={`flex h-8 w-8 flex-none items-center justify-center rounded-full text-xs font-semibold ${
                    round.inApp
                      ? "bg-[color:var(--color-accent)] text-white"
                      : "border border-[color:var(--color-border)] bg-[color:var(--color-surface-elevated)] text-[color:var(--color-muted)]"
                  }`}
                >
                  {round.number}
                </span>
                <h2 className="text-base font-semibold tracking-tight text-[color:var(--color-foreground)]">
                  {round.title}
                </h2>
              </div>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                  round.inApp
                    ? "border-[color:var(--color-accent)]/40 bg-[color:var(--color-accent)]/10 text-[color:var(--color-accent)]"
                    : "border-[color:var(--color-border)] bg-[color:var(--color-surface-elevated)] text-[color:var(--color-muted)]"
                }`}
              >
                {round.where}
              </span>
            </div>

            <div className="mt-3 space-y-2 text-pretty text-sm leading-relaxed text-[color:var(--color-muted)] sm:pl-11">
              {round.paragraphs.map((paragraph, idx) => (
                <p key={idx}>{paragraph}</p>
              ))}
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-8 flex justify-center">
        <BackToHomeLink />
      </div>
    </div>
  );
}
