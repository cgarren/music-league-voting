import type { Metadata } from "next";
import type { ReactNode } from "react";
import { BackToHomeLink } from "@/components/BackToHomeLink";

export const metadata: Metadata = {
  title: "How voting works · Music League Topic Voting",
  description:
    "How Music League topics are submitted, voted on across two in-app rounds, and finalized on Zoom.",
};

type ProcessStep = {
  number: number;
  title: string;
  bullets: ReactNode[];
};

const STEPS: ProcessStep[] = [
  {
    number: 1,
    title: "Submissions — Suggest topics",
    bullets: [
      <>
        Submit your own topic ideas in this app during the{" "}
        <span className="font-medium text-[color:var(--color-foreground)]">
          Submissions
        </span>{" "}
        phase (up to the session’s per-person limit, if one is set).
      </>,
      <>
        Keep each idea to a short phrase (up to{" "}
        <span className="font-medium text-[color:var(--color-foreground)]">
          100 characters
        </span>
        )—exact wording comes later.
      </>,
      "Submissions are displayed anonymously as they arrive, with similarity warnings to help avoid duplicates.",
      "Before voting starts, the admin cleans up duplicates or noise and promotes the topic pool to Round 1.",
    ],
  },
  {
    number: 2,
    title: "Round 1 — Pick 3 candidates",
    bullets: [
      <>
        Browse the topic pool anonymously (submitters stay hidden) and pick{" "}
        <span className="font-medium text-[color:var(--color-foreground)]">
          exactly 3 topics
        </span>{" "}
        you want to see this season.
      </>,
      <>
        Missing an idea? You can write in{" "}
        <span className="font-medium text-[color:var(--color-foreground)]">
          1 topic of your own
        </span>{" "}
        directly on the ballot—it counts as one of your 3 picks.
      </>,
      "You can edit and re-save your ballot anytime until Round 1 closes.",
      <>
        Any topic with{" "}
        <span className="font-medium text-[color:var(--color-foreground)]">
          at least 1 vote
        </span>{" "}
        advances to Round 2.
      </>,
    ],
  },
  {
    number: 3,
    title: "Round 2 — Spend 10 votes",
    bullets: [
      <>
        Just like a normal week of Music League, you get{" "}
        <span className="font-medium text-[color:var(--color-foreground)]">
          10 total votes
        </span>{" "}
        to spread across the Round 1 finalists.
      </>,
      "Stack all 10 on one favorite or divide them across several—you must spend all 10 votes to save, and you can revise until Round 2 closes.",
      "Submitters remain hidden during voting so everyone votes on the idea itself.",
      "Once Round 2 closes, the top-voted topics win a spot in the season and the results page reveals who submitted each one.",
    ],
  },
  {
    number: 4,
    title: "Round 3 — Finalize on Zoom",
    bullets: [
      <>
        Whoever submitted a winning topic writes a preliminary{" "}
        <span className="font-medium text-[color:var(--color-foreground)]">
          prompt and subprompt
        </span>{" "}
        to bring to the Zoom.
      </>,
      "Together on the Zoom call, we iron out the final wording for every prompt.",
      "As a group, we also decide on round ordering, submission deadlines, and any other season details.",
    ],
  },
];

export default function HowVotingWorksPage() {
  return (
    <div className="mx-auto w-full max-w-2xl px-6 py-10">
      <header className="mb-8 text-center">
        <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
          How voting works
        </h1>
        <p className="mt-2 text-pretty text-sm text-[color:var(--color-muted)]">
          Picking next season’s Music League prompts happens in four stages:
          topic submissions and two anonymous voting rounds here in the app,
          followed by a group Zoom to finalize the details.
        </p>
      </header>

      <ol className="space-y-4">
        {STEPS.map((step) => (
          <li
            key={step.number}
            className="rounded-xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] p-5"
          >
            <div className="flex items-center gap-3">
              <span
                aria-hidden
                className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-[color:var(--color-accent)] text-xs font-semibold text-white"
              >
                {step.number}
              </span>
              <h2 className="text-base font-semibold tracking-tight text-[color:var(--color-foreground)]">
                {step.title}
              </h2>
            </div>

            <ul className="mt-3 list-disc space-y-1.5 pl-5 text-pretty text-sm leading-relaxed text-[color:var(--color-muted)] sm:ml-11">
              {step.bullets.map((bullet, idx) => (
                <li key={idx}>{bullet}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>

      <div className="mt-8 flex justify-center">
        <BackToHomeLink />
      </div>
    </div>
  );
}
