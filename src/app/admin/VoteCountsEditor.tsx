"use client";

import { useMemo, useState, useTransition } from "react";
import { updateVoteCounts } from "@/app/actions/admin";
import { pluralize } from "@/lib/pluralize";
import {
  MAX_ROUND1_VOTES,
  MAX_ROUND2_NEGATIVE_VOTES,
  MAX_ROUND2_VOTES,
  MIN_ROUND1_VOTES,
  MIN_ROUND2_NEGATIVE_VOTES,
  MIN_ROUND2_VOTES,
} from "@/lib/votingConfig";
import type { Phase } from "@/lib/session";

type Props = {
  phase: Phase;
  round1VotesPerUser: number;
  round2VotesPerUser: number;
  round2NegativeVotesPerUser: number;
  maxExistingR1Picks: number;
  maxExistingR2Votes: number;
  maxExistingR2Negatives: number;
  r1VoterCount: number;
  r2VoterCount: number;
};

export function VoteCountsEditor({
  phase,
  round1VotesPerUser,
  round2VotesPerUser,
  round2NegativeVotesPerUser,
  maxExistingR1Picks,
  maxExistingR2Votes,
  maxExistingR2Negatives,
  r1VoterCount,
  r2VoterCount,
}: Props) {
  const [savedR1, setSavedR1] = useState(String(round1VotesPerUser));
  const [savedR2, setSavedR2] = useState(String(round2VotesPerUser));
  const [savedR2Neg, setSavedR2Neg] = useState(String(round2NegativeVotesPerUser));
  const [r1, setR1] = useState(String(round1VotesPerUser));
  const [r2, setR2] = useState(String(round2VotesPerUser));
  const [r2Neg, setR2Neg] = useState(String(round2NegativeVotesPerUser));
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);

  const r1Locked = !["setup", "submitting", "round1"].includes(phase);
  const r2Locked = !["setup", "submitting", "round1", "round2"].includes(phase);

  const parsedR1 = Number(r1);
  const parsedR2 = Number(r2);
  const parsedR2Neg = r2Neg.trim() === "" ? NaN : Number(r2Neg);
  const r1Valid =
    Number.isInteger(parsedR1) &&
    parsedR1 >= MIN_ROUND1_VOTES &&
    parsedR1 <= MAX_ROUND1_VOTES;
  const r2Valid =
    Number.isInteger(parsedR2) &&
    parsedR2 >= MIN_ROUND2_VOTES &&
    parsedR2 <= MAX_ROUND2_VOTES;
  const r2NegValid =
    Number.isInteger(parsedR2Neg) &&
    parsedR2Neg >= MIN_ROUND2_NEGATIVE_VOTES &&
    parsedR2Neg <= MAX_ROUND2_NEGATIVE_VOTES;

  const isDirty =
    Number(r1) !== Number(savedR1) ||
    Number(r2) !== Number(savedR2) ||
    Number(r2Neg) !== Number(savedR2Neg);

  const r1LowerThanExisting =
    !r1Locked && r1Valid && r1VoterCount > 0 && parsedR1 < maxExistingR1Picks;
  const r2LowerThanExisting =
    !r2Locked && r2Valid && r2VoterCount > 0 && parsedR2 < maxExistingR2Votes;
  const r2NegLowerThanExisting =
    !r2Locked &&
    r2NegValid &&
    r2VoterCount > 0 &&
    parsedR2Neg < maxExistingR2Negatives;

  const r1ChangedAfterVotes =
    !r1Locked &&
    r1Valid &&
    r1VoterCount > 0 &&
    parsedR1 !== Number(savedR1) &&
    !r1LowerThanExisting;
  const r2ChangedAfterVotes =
    !r2Locked &&
    r2Valid &&
    r2NegValid &&
    r2VoterCount > 0 &&
    (parsedR2 !== Number(savedR2) || parsedR2Neg !== Number(savedR2Neg)) &&
    !r2LowerThanExisting &&
    !r2NegLowerThanExisting;

  const validationMessage = useMemo(() => {
    if (!r1Valid) {
      return `Round 1 picks must be a whole number between ${MIN_ROUND1_VOTES} and ${MAX_ROUND1_VOTES}.`;
    }
    if (!r2Valid) {
      return `Round 2 upvotes must be a whole number between ${MIN_ROUND2_VOTES} and ${MAX_ROUND2_VOTES}.`;
    }
    if (!r2NegValid) {
      return `Round 2 downvotes must be a whole number between ${MIN_ROUND2_NEGATIVE_VOTES} and ${MAX_ROUND2_NEGATIVE_VOTES}.`;
    }
    if (r1LowerThanExisting) {
      return `Can't lower Round 1 picks below ${maxExistingR1Picks} because voters have already cast ${maxExistingR1Picks} ${pluralize(maxExistingR1Picks, "pick", "picks")}.`;
    }
    if (r2LowerThanExisting) {
      return `Can't lower Round 2 upvotes below ${maxExistingR2Votes} because voters have already spent ${maxExistingR2Votes} ${pluralize(maxExistingR2Votes, "vote", "votes")}.`;
    }
    if (r2NegLowerThanExisting) {
      return `Can't lower Round 2 downvotes below ${maxExistingR2Negatives} because voters have already spent ${maxExistingR2Negatives} ${pluralize(maxExistingR2Negatives, "downvote", "downvotes")}.`;
    }
    return null;
  }, [
    r1Valid,
    r2Valid,
    r2NegValid,
    r1LowerThanExisting,
    r2LowerThanExisting,
    r2NegLowerThanExisting,
    maxExistingR1Picks,
    maxExistingR2Votes,
    maxExistingR2Negatives,
  ]);

  const canSave = !pending && isDirty && !validationMessage;

  const handleSave = () => {
    setError(null);
    setJustSaved(false);
    if (validationMessage) {
      setError(validationMessage);
      return;
    }
    startTransition(async () => {
      try {
        const formData = new FormData();
        formData.set("round1_votes_per_user", String(parsedR1));
        formData.set("round2_votes_per_user", String(parsedR2));
        formData.set("round2_negative_votes_per_user", String(parsedR2Neg));
        await updateVoteCounts(formData);
        setSavedR1(String(parsedR1));
        setSavedR2(String(parsedR2));
        setSavedR2Neg(String(parsedR2Neg));
        setR1(String(parsedR1));
        setR2(String(parsedR2));
        setR2Neg(String(parsedR2Neg));
        setJustSaved(true);
      } catch (err) {
        setError((err as Error).message);
      }
    });
  };

  return (
    <div className="mt-4 flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-sm font-medium">
          <span>
            Round 1 picks ({MIN_ROUND1_VOTES}–{MAX_ROUND1_VOTES})
          </span>
          <input
            type="number"
            min={MIN_ROUND1_VOTES}
            max={MAX_ROUND1_VOTES}
            step={1}
            value={r1}
            disabled={r1Locked}
            onChange={(e) => {
              setR1(e.target.value);
              setError(null);
              setJustSaved(false);
            }}
            className="w-28 rounded-lg border border-[color:var(--color-border)] bg-[color:var(--color-surface-elevated)] px-3 py-2 text-sm tabular-nums focus:border-[color:var(--color-accent)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
          />
          <span className="text-[11px] font-normal text-[color:var(--color-muted)]">
            {r1Locked
              ? "Locked (Round 1 closed)."
              : "Exact picks required in Round 1."}
          </span>
        </label>

        <label className="flex flex-col gap-1 text-sm font-medium">
          <span>
            Round 2 upvotes ({MIN_ROUND2_VOTES}–{MAX_ROUND2_VOTES})
          </span>
          <input
            type="number"
            min={MIN_ROUND2_VOTES}
            max={MAX_ROUND2_VOTES}
            step={1}
            value={r2}
            disabled={r2Locked}
            onChange={(e) => {
              setR2(e.target.value);
              setError(null);
              setJustSaved(false);
            }}
            className="w-28 rounded-lg border border-[color:var(--color-border)] bg-[color:var(--color-surface-elevated)] px-3 py-2 text-sm tabular-nums focus:border-[color:var(--color-accent)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
          />
          <span className="text-[11px] font-normal text-[color:var(--color-muted)]">
            {r2Locked
              ? "Locked (Round 2 closed)."
              : "Stackable positive votes in Round 2."}
          </span>
        </label>

        <label className="flex flex-col gap-1 text-sm font-medium">
          <span>
            Round 2 downvotes ({MIN_ROUND2_NEGATIVE_VOTES}–{MAX_ROUND2_NEGATIVE_VOTES})
          </span>
          <input
            type="number"
            min={MIN_ROUND2_NEGATIVE_VOTES}
            max={MAX_ROUND2_NEGATIVE_VOTES}
            step={1}
            value={r2Neg}
            disabled={r2Locked}
            onChange={(e) => {
              setR2Neg(e.target.value);
              setError(null);
              setJustSaved(false);
            }}
            className="w-28 rounded-lg border border-[color:var(--color-border)] bg-[color:var(--color-surface-elevated)] px-3 py-2 text-sm tabular-nums focus:border-[color:var(--color-downvote)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
          />
          <span className="text-[11px] font-normal text-[color:var(--color-muted)]">
            {r2Locked
              ? "Locked (Round 2 closed)."
              : "0 = disabled. Separate pool on top of upvotes."}
          </span>
        </label>
      </div>

      {(r1ChangedAfterVotes || r2ChangedAfterVotes) && (
        <p className="rounded-lg border border-[color:rgba(249,115,22,0.35)] bg-[color:rgba(249,115,22,0.1)] px-3 py-2 text-xs text-[color:rgb(251,146,60)]">
          Votes have already been cast in{" "}
          {r1ChangedAfterVotes && r2ChangedAfterVotes
            ? "Rounds 1 and 2"
            : r1ChangedAfterVotes
              ? "Round 1"
              : "Round 2"}
          . Let existing voters know they can update their ballots to match the new vote totals.
        </p>
      )}

      {validationMessage ? (
        <p className="text-xs text-[color:var(--color-danger)]">{validationMessage}</p>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-3">
        {error && error !== validationMessage ? (
          <p className="text-xs text-[color:var(--color-danger)]">{error}</p>
        ) : justSaved && !isDirty ? (
          <span className="text-xs text-[color:var(--color-success)]">
            Saved — R1: {savedR1}, R2: +{savedR2}
            {Number(savedR2Neg) > 0 ? ` / −${savedR2Neg}` : ""}
          </span>
        ) : null}
        <button
          type="button"
          onClick={handleSave}
          disabled={!canSave}
          className="rounded-full bg-[color:var(--color-accent)] px-5 py-2 text-sm font-medium text-white hover:bg-[color:var(--color-accent-strong)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          {pending ? "Saving…" : "Save vote counts"}
        </button>
      </div>
    </div>
  );
}
