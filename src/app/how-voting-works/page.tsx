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

function B({ children }: { children: ReactNode }) {
  return (
    <strong className="font-semibold text-[color:var(--color-foreground)]">
      {children}
    </strong>
  );
}

const STEPS: ProcessStep[] = [
  {
    number: 1,
    title: "Submissions",
    bullets: [
      <>
        <B>Submit your own topic ideas</B> (up to the session’s per-person limit, if one is set)
      </>,
      <>
        <B>Keep each idea to a short phrase</B> (up to 100 characters). Exact
        wording comes later
      </>,
      <>
        <B>Submissions appear anonymously</B> as they arrive, with similarity
        warnings to help avoid duplicates
      </>,
    ],
  },
  {
    number: 2,
    title: "Narrow the ideas",
    bullets: [
      <>
        <B>Browse the topic pool and pick exactly 3 topics</B> you want to see
      </>,
      <>
        Optionally, <B>write in 1 topic of your own</B> for any last
        minute additions
      </>,
      <>
        <B>Edit and re-save your ballot anytime</B> until Round 1 closes
      </>,
      <>
        <B>Any topic with at least 1 vote advances</B> to the next round
      </>,
    ],
  },
  {
    number: 3,
    title: "Vote on favorites",
    bullets: [
      <>
        <B>Spend 10 total votes</B> across the Round 1 finalists, just like a
        normal week of Music League
      </>,
      <>
        <B>Stack votes or spread them out</B>. You must spend all 10 votes
      </>,
      <>
        <B>Edit and re-save your ballot anytime</B> until Round 2 closes
      </>,
      <>
        <B>The top-voted topics receive a spot</B> in the season, and the results
        page reveals who submitted each one.
      </>,
    ],
  },
  {
    number: 4,
    title: "Finalize on Zoom",
    bullets: [
      <>
        <B>Write a preliminary prompt and subprompt</B> to bring to the Zoom if
        your submitted topic(s) won.
      </>,
      <>
        <B>Iron out the final wording together</B> as a group on the Zoom.
      </>,
      <>
        <B>Decide on round ordering and submission deadlines</B>, along with any
        remaining season details.
      </>,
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
