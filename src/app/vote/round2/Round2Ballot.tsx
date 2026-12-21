"use client";

import { useMemo, useState, useTransition } from "react";
import { submitRound2Ballot } from "@/app/actions/vote";
import { DeadlineNotice } from "@/components/DeadlineNotice";
import { formatTopicDisplay } from "@/lib/formatTopicDisplay";
import { pluralize } from "@/lib/pluralize";

type Topic = {
  topic_id: string;
  topic_text: string;
};

type BallotFilter = "all" | "upvoted" | "downvoted";

export function Round2Ballot({
  sessionId,
  topics,
  existing,
  totalVotes,
  negativeVotes = 0,
  deadlineAt,
  deadlineTimezone,
}: {
  sessionId: string;
  topics: Topic[];
  existing: Record<string, number>;
  totalVotes: number;
  negativeVotes?: number;
  deadlineAt: string | null;
  deadlineTimezone: string | null;
}) {
  const hasDownvotes = negativeVotes > 0;
  const [weights, setWeights] = useState<Record<string, number>>(() =>
    Object.fromEntries(topics.map((t) => [t.topic_id, existing[t.topic_id] ?? 0])),
  );
  const [savedWeights, setSavedWeights] = useState<Record<string, number>>(() =>
    Object.fromEntries(topics.map((t) => [t.topic_id, existing[t.topic_id] ?? 0])),
  );
  const [filter, setFilter] = useState<BallotFilter>("all");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);

  const posSpent = useMemo(
    () => Object.values(weights).reduce((s, w) => s + (w > 0 ? w : 0), 0),
    [weights],
  );
  const negSpent = useMemo(
    () => Object.values(weights).reduce((s, w) => s + (w < 0 ? -w : 0), 0),
    [weights],
  );
  const posRemaining = totalVotes - posSpent;
  const negRemaining = negativeVotes - negSpent;
  const isComplete = posRemaining === 0 && negRemaining === 0;

  const upvotedCount = useMemo(
    () => topics.filter((t) => (weights[t.topic_id] ?? 0) > 0).length,
    [topics, weights],
  );
  const downvotedCount = useMemo(
    () => topics.filter((t) => (weights[t.topic_id] ?? 0) < 0).length,
    [topics, weights],
  );

  const visibleTopics = useMemo(() => {
    if (!hasDownvotes || filter === "all") return topics;
    if (filter === "upvoted") {
      return topics.filter((t) => (weights[t.topic_id] ?? 0) > 0);
    }
    return topics.filter((t) => (weights[t.topic_id] ?? 0) < 0);
  }, [hasDownvotes, filter, topics, weights]);

  const isDirty = useMemo(() => {
    for (const t of topics) {
      if ((weights[t.topic_id] ?? 0) !== (savedWeights[t.topic_id] ?? 0))
        return true;
    }
    return false;
  }, [weights, savedWeights, topics]);

  const adjust = (id: string, direction: "upvote" | "downvote" | "remove") => {
    setError(null);
    setJustSaved(false);
    setWeights((prev) => {
      const current = prev[id] ?? 0;
      if (direction === "remove") {
        // Hard stop at 0: never cross from upvote to downvote (or vice versa).
        if (current > 0) return { ...prev, [id]: current - 1 };
        if (current < 0) return { ...prev, [id]: current + 1 };
        return prev;
      }

      if (direction === "upvote") {
        if (current < 0) return prev; // safety: must return to 0 first
        if (posSpent >= totalVotes) {
          setError(
            `You only have ${totalVotes} ${pluralize(totalVotes, hasDownvotes ? "upvote" : "vote", hasDownvotes ? "upvotes" : "votes")} to spend.`,
          );
          return prev;
        }
        return { ...prev, [id]: current + 1 };
      }

      // direction === "downvote"
      if (!hasDownvotes || current > 0) return prev;
      if (negSpent >= negativeVotes) {
        setError(
          `You only have ${negativeVotes} ${pluralize(negativeVotes, "downvote", "downvotes")} to spend.`,
        );
        return prev;
      }
      return { ...prev, [id]: current - 1 };
    });
  };

  const reset = () => {
    setError(null);
    setJustSaved(false);
    setFilter("all");
    setWeights(Object.fromEntries(topics.map((t) => [t.topic_id, 0])));
  };

  const incompleteTooltip = (() => {
    if (isComplete) return undefined;
    const parts: string[] = [];
    if (posRemaining > 0) {
      parts.push(
        `${posRemaining} more ${pluralize(posRemaining, hasDownvotes ? "upvote" : "vote", hasDownvotes ? "upvotes" : "votes")}`,
      );
    }
    if (hasDownvotes && negRemaining > 0) {
      parts.push(
        `${negRemaining} more ${pluralize(negRemaining, "downvote", "downvotes")}`,
      );
    }
    return parts.length > 0
      ? `Spend ${parts.join(" and ")} to save your ballot.`
      : "Adjust your votes until both pools are balanced.";
  })();

  const handleSubmit = () => {
    setError(null);
    startTransition(async () => {
      try {
        await submitRound2Ballot({
          session_id: sessionId,
          allocations: topics.map((t) => ({
            topic_id: t.topic_id,
            weight: weights[t.topic_id] ?? 0,
          })),
        });
        setSavedWeights({ ...weights });
        setJustSaved(true);
      } catch (e) {
        setError((e as Error).message);
      }
    });
  };

  return (
    <div className="mx-auto w-full max-w-2xl px-6 py-10">
      <header className="mb-6">
        <span className="rounded-full border border-[color:var(--color-accent)]/40 bg-[color:var(--color-accent)]/10 px-3 py-1 text-xs font-medium tracking-wide text-[color:var(--color-accent)]">
          Round 2
        </span>
        <h1 className="mt-4 text-balance text-3xl font-semibold tracking-tight">
          {hasDownvotes
            ? `Spend your ${totalVotes} ${pluralize(totalVotes, "upvote", "upvotes")} & ${negativeVotes} ${pluralize(negativeVotes, "downvote", "downvotes")}`
            : `Spend your ${totalVotes} ${pluralize(totalVotes, "vote", "votes")}`}
        </h1>
        <p className="mt-2 text-pretty text-sm text-[color:var(--color-muted)]">
          {hasDownvotes
            ? "Stack votes on one topic or spread them around — you must spend both pools. Vote on the idea, not the wording; that gets figured out later. You can revise until Round 2 closes."
            : `Pile all ${totalVotes} on one, or spread them around — you must spend every vote. Vote on the idea, not the wording; that gets figured out later. You can revise until Round 2 closes.`}
        </p>

        {hasDownvotes ? (
          <div className="mt-4 rounded-xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] p-4">
            <div className="flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[color:var(--color-accent)]/40 bg-[color:var(--color-accent)]/15 px-3 py-1 text-xs font-medium text-[color:var(--color-accent)]">
                <strong className="tabular-nums">+{totalVotes}</strong>{" "}
                {pluralize(totalVotes, "upvote", "upvotes")} to boost favorites
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[color:var(--color-downvote)]/40 bg-[color:var(--color-downvote)]/15 px-3 py-1 text-xs font-medium text-[color:var(--color-downvote)]">
                <strong className="tabular-nums">−{negativeVotes}</strong>{" "}
                {pluralize(negativeVotes, "downvote", "downvotes")} to deduct points
              </span>
            </div>
            <p className="mt-2.5 text-xs text-[color:var(--color-muted)]">
              These two pools are separate — spending a downvote never uses your
              upvotes. Each topic can receive upvotes or downvotes (not both).
            </p>
          </div>
        ) : null}

        <DeadlineNotice
          deadline={deadlineAt}
          roundLabel="Round 2"
          originalTimezone={deadlineTimezone}
        />
      </header>

      <div className="sticky top-0 z-10 -mx-6 mb-4 border-b border-[color:var(--color-border)] bg-[color:var(--color-background)]/90 px-6 py-3 backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {hasDownvotes ? (
            <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
              <PoolPill
                label="Upvotes"
                remaining={posRemaining}
                total={totalVotes}
                tone="upvote"
              />
              <PoolPill
                label="Downvotes"
                remaining={negRemaining}
                total={negativeVotes}
                tone="downvote"
              />
            </div>
          ) : (
            <p className="text-sm tabular-nums">
              <span
                className={`font-semibold ${
                  posRemaining === 0
                    ? "text-[color:var(--color-success)]"
                    : posRemaining < 0
                      ? "text-[color:var(--color-danger)]"
                      : ""
                }`}
              >
                {posRemaining}
              </span>
              <span className="text-[color:var(--color-muted)]">
                {" "}
                {pluralize(posRemaining, "vote", "votes")} left
              </span>
            </p>
          )}

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={reset}
              className="text-xs text-[color:var(--color-muted)] hover:text-[color:var(--color-foreground)]"
            >
              Reset
            </button>
            {justSaved && !isDirty ? (
              <span className="text-xs text-[color:var(--color-success)]">
                Ballot saved
              </span>
            ) : null}
            <button
              type="button"
              onClick={handleSubmit}
              disabled={pending || !isDirty || !isComplete}
              title={incompleteTooltip}
              className="rounded-full bg-[color:var(--color-accent)] px-5 py-2 text-sm font-medium text-white hover:bg-[color:var(--color-accent-strong)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {pending ? "Saving…" : isDirty ? "Save ballot" : "Saved"}
            </button>
          </div>
        </div>

        {hasDownvotes ? (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-1.5">
              <FilterChip
                active={filter === "all"}
                onClick={() => setFilter("all")}
                label={`All (${topics.length})`}
              />
              <FilterChip
                active={filter === "upvoted"}
                onClick={() => setFilter("upvoted")}
                label={`Upvoted (${upvotedCount})`}
                tone="upvote"
              />
              <FilterChip
                active={filter === "downvoted"}
                onClick={() => setFilter("downvoted")}
                label={`Downvoted (${downvotedCount})`}
                tone="downvote"
              />
            </div>
            <span className="text-[color:var(--color-muted)]">
              <span className="text-[color:var(--color-downvote)]">−</span> downvote ·{" "}
              <span className="text-[color:var(--color-accent)]">+</span> upvote
            </span>
          </div>
        ) : null}
      </div>

      {error ? (
        <p className="mb-4 rounded-lg border border-[color:var(--color-danger)]/40 bg-[color:var(--color-danger)]/10 px-3 py-2 text-sm text-[color:var(--color-danger)]">
          {error}
        </p>
      ) : null}

      {visibleTopics.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[color:var(--color-border)] px-6 py-10 text-center text-sm text-[color:var(--color-muted)]">
          <p>
            No {filter === "upvoted" ? "upvoted" : "downvoted"} topics yet.
          </p>
          <button
            type="button"
            onClick={() => setFilter("all")}
            className="mt-2 text-xs font-medium text-[color:var(--color-accent)] hover:underline"
          >
            Show all topics
          </button>
        </div>
      ) : (
        <ul className="space-y-2">
          {visibleTopics.map((t) => {
            const w = weights[t.topic_id] ?? 0;
            const isUp = w > 0;
            const isDown = w < 0;
            const label = formatTopicDisplay(t.topic_text);

            const minusDisabled = !hasDownvotes
              ? w <= 0
              : isUp
                ? false // removes 1 upvote down to 0
                : negRemaining <= 0; // adds 1 more downvote

            const plusDisabled = isDown
              ? false // removes 1 downvote back up to 0
              : posRemaining <= 0; // adds 1 more upvote

            const onMinus = () => {
              if (isUp) adjust(t.topic_id, "remove");
              else adjust(t.topic_id, "downvote");
            };

            const onPlus = () => {
              if (isDown) adjust(t.topic_id, "remove");
              else adjust(t.topic_id, "upvote");
            };

            const minusAria = isUp
              ? `Remove 1 upvote from ${label}`
              : hasDownvotes
                ? `Add 1 downvote to ${label}`
                : `Remove 1 vote from ${label}`;

            const plusAria = isDown
              ? `Remove 1 downvote from ${label}`
              : hasDownvotes
                ? `Add 1 upvote to ${label}`
                : `Add 1 vote to ${label}`;

            return (
              <li
                key={t.topic_id}
                className={`rounded-xl border px-4 py-3 transition-colors ${
                  isUp
                    ? "border-[color:var(--color-accent)]/60 bg-[color:var(--color-accent)]/5"
                    : isDown
                      ? "border-[color:var(--color-downvote)]/60 bg-[color:var(--color-downvote)]/5"
                      : "border-[color:var(--color-border)] bg-[color:var(--color-surface)]"
                }`}
              >
                <div className="flex items-center gap-4">
                  <div className="min-w-0 flex-1 wrap-anywhere">
                    <p className="text-sm font-medium text-pretty">{label}</p>
                    {hasDownvotes && (isUp || isDown) ? (
                      <span
                        className={`mt-1 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          isUp
                            ? "bg-[color:var(--color-accent)]/15 text-[color:var(--color-accent)]"
                            : "bg-[color:var(--color-downvote)]/15 text-[color:var(--color-downvote)]"
                        }`}
                      >
                        {isUp
                          ? `${w} ${pluralize(w, "upvote", "upvotes")}`
                          : `${Math.abs(w)} ${pluralize(Math.abs(w), "downvote", "downvotes")}`}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onMinus}
                      disabled={minusDisabled}
                      title={minusAria}
                      className={`flex h-8 w-8 items-center justify-center rounded-full border text-lg leading-none transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
                        hasDownvotes && !isUp
                          ? "border-[color:var(--color-downvote)]/40 text-[color:var(--color-downvote)] hover:border-[color:var(--color-downvote)] hover:bg-[color:var(--color-downvote)]/10"
                          : "border-[color:var(--color-border)] hover:border-[color:var(--color-accent)]"
                      }`}
                      aria-label={minusAria}
                    >
                      −
                    </button>
                    <span
                      className={`w-8 text-center text-sm font-semibold tabular-nums ${
                        isUp
                          ? "text-[color:var(--color-accent)]"
                          : isDown
                            ? "text-[color:var(--color-downvote)]"
                            : "text-[color:var(--color-muted)]"
                      }`}
                    >
                      {isUp && hasDownvotes
                        ? `+${w}`
                        : isDown
                          ? `−${Math.abs(w)}`
                          : w}
                    </span>
                    <button
                      type="button"
                      onClick={onPlus}
                      disabled={plusDisabled}
                      title={plusAria}
                      className={`flex h-8 w-8 items-center justify-center rounded-full border text-lg leading-none transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
                        hasDownvotes && !isDown
                          ? "border-[color:var(--color-accent)]/40 text-[color:var(--color-accent)] hover:border-[color:var(--color-accent)] hover:bg-[color:var(--color-accent)]/10"
                          : "border-[color:var(--color-border)] hover:border-[color:var(--color-accent)]"
                      }`}
                      aria-label={plusAria}
                    >
                      +
                    </button>
                  </div>
                </div>
                {isUp ? (
                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[color:var(--color-border)]">
                    <div
                      className="h-full bg-[color:var(--color-accent)]"
                      style={{ width: `${(w / totalVotes) * 100}%` }}
                    />
                  </div>
                ) : isDown ? (
                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[color:var(--color-border)]">
                    <div
                      className="h-full bg-[color:var(--color-downvote)]"
                      style={{ width: `${(Math.abs(w) / negativeVotes) * 100}%` }}
                    />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function PoolPill({
  label,
  remaining,
  total,
  tone,
}: {
  label: string;
  remaining: number;
  total: number;
  tone: "upvote" | "downvote";
}) {
  const done = remaining === 0;
  const activeColor =
    tone === "upvote"
      ? "border-[color:var(--color-accent)]/40 bg-[color:var(--color-accent)]/10 text-[color:var(--color-accent)]"
      : "border-[color:var(--color-downvote)]/40 bg-[color:var(--color-downvote)]/10 text-[color:var(--color-downvote)]";
  const doneColor =
    "border-[color:var(--color-success)]/40 bg-[color:var(--color-success)]/10 text-[color:var(--color-success)]";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium ${
        done ? doneColor : activeColor
      }`}
    >
      <span>{label}:</span>
      {done ? (
        <span>✓ Done</span>
      ) : (
        <span>
          {remaining} / {total} left
        </span>
      )}
    </span>
  );
}

function FilterChip({
  active,
  onClick,
  label,
  tone,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  tone?: "upvote" | "downvote";
}) {
  const activeClass =
    tone === "downvote"
      ? "border-[color:var(--color-downvote)]/50 bg-[color:var(--color-downvote)]/15 text-[color:var(--color-downvote)]"
      : "border-[color:var(--color-accent)]/50 bg-[color:var(--color-accent)]/15 text-[color:var(--color-accent)]";
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-2.5 py-0.5 font-medium transition-colors ${
        active
          ? activeClass
          : "border-[color:var(--color-border)] bg-[color:var(--color-surface)] text-[color:var(--color-muted)] hover:text-[color:var(--color-foreground)]"
      }`}
    >
      {label}
    </button>
  );
}
