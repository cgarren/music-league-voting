"use client";

import { useMemo, useState, useTransition } from "react";
import { updateSubmissionCap } from "@/app/actions/admin";
import { pluralize } from "@/lib/pluralize";

const PRESETS = [1, 2, 3, 5, 10] as const;

type Props = {
  currentCap: number | null;
  /** Number of submissions made so far by each distinct submitter in this session. */
  userCounts: number[];
};

export function SubmissionCapEditor({ currentCap, userCounts }: Props) {
  const initialMode = currentCap !== null ? "limited" : "unlimited";
  const initialLimit = currentCap !== null ? String(currentCap) : "3";

  const [savedMode, setSavedMode] = useState<"unlimited" | "limited">(initialMode);
  const [savedLimit, setSavedLimit] = useState<string>(initialLimit);
  const [mode, setMode] = useState<"unlimited" | "limited">(initialMode);
  const [limit, setLimit] = useState<string>(initialLimit);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);

  const parsedLimit = useMemo(() => {
    if (mode === "unlimited") return null;
    const n = Number(limit);
    if (!Number.isInteger(n) || n < 1 || n > 1000) return NaN;
    return n;
  }, [mode, limit]);

  const isValid = mode === "unlimited" || !Number.isNaN(parsedLimit);

  const isDirty = useMemo(() => {
    if (mode !== savedMode) return true;
    if (mode === "limited") {
      return Number(limit) !== Number(savedLimit);
    }
    return false;
  }, [mode, limit, savedMode, savedLimit]);

  const usersOverCap = useMemo(() => {
    if (mode !== "limited" || parsedLimit === null || Number.isNaN(parsedLimit)) {
      return 0;
    }
    return userCounts.filter((c) => c > parsedLimit).length;
  }, [mode, parsedLimit, userCounts]);

  const handleSave = () => {
    setError(null);
    setJustSaved(false);
    if (!isValid) {
      setError("Enter a whole number between 1 and 1000.");
      return;
    }
    startTransition(async () => {
      try {
        const formData = new FormData();
        formData.set("submission_cap", mode === "limited" ? String(parsedLimit) : "");
        await updateSubmissionCap(formData);
        setSavedMode(mode);
        if (mode === "limited" && parsedLimit !== null) {
          setSavedLimit(String(parsedLimit));
          setLimit(String(parsedLimit));
        }
        setJustSaved(true);
      } catch (err) {
        setError((err as Error).message);
      }
    });
  };

  return (
    <div className="mt-4 flex flex-col gap-4">
      {/* Mode toggle */}
      <div
        role="radiogroup"
        aria-label="Submission cap mode"
        className="inline-flex self-start rounded-lg border border-[color:var(--color-border)] bg-[color:var(--color-surface)] p-1"
      >
        <button
          type="button"
          role="radio"
          aria-checked={mode === "unlimited"}
          onClick={() => {
            setMode("unlimited");
            setError(null);
            setJustSaved(false);
          }}
          className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
            mode === "unlimited"
              ? "bg-[color:var(--color-accent)] text-white shadow-sm"
              : "text-[color:var(--color-muted)] hover:text-[color:var(--color-foreground)]"
          }`}
        >
          Unlimited
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={mode === "limited"}
          onClick={() => {
            setMode("limited");
            setError(null);
            setJustSaved(false);
          }}
          className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
            mode === "limited"
              ? "bg-[color:var(--color-accent)] text-white shadow-sm"
              : "text-[color:var(--color-muted)] hover:text-[color:var(--color-foreground)]"
          }`}
        >
          Set a limit
        </button>
      </div>

      {mode === "unlimited" ? (
        <p className="text-xs text-[color:var(--color-muted)]">
          Anyone can submit as many topic ideas as they like while submissions are open.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm font-medium">
              Max submissions per user
              <input
                type="number"
                min={1}
                max={1000}
                step={1}
                value={limit}
                onChange={(e) => {
                  setLimit(e.target.value);
                  setError(null);
                  setJustSaved(false);
                }}
                className="mt-1 block w-28 rounded-lg border border-[color:var(--color-border)] bg-[color:var(--color-surface-elevated)] px-3 py-2 text-sm tabular-nums focus:border-[color:var(--color-accent)] focus:outline-none"
              />
            </label>

            <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
              <span className="mr-1 text-[11px] text-[color:var(--color-muted)]">
                Quick set:
              </span>
              {PRESETS.map((preset) => {
                const active = Number(limit) === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setLimit(String(preset));
                      setError(null);
                      setJustSaved(false);
                    }}
                    className={`rounded-full border px-2.5 py-1 text-xs tabular-nums transition-colors ${
                      active
                        ? "border-[color:var(--color-accent)] bg-[color:var(--color-accent)]/15 font-medium text-[color:var(--color-accent)]"
                        : "border-[color:var(--color-border)] bg-[color:var(--color-surface)] text-[color:var(--color-muted)] hover:border-[color:var(--color-accent)]/60 hover:text-[color:var(--color-foreground)]"
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          {parsedLimit !== null && !Number.isNaN(parsedLimit) && (
            <p className="text-xs text-[color:var(--color-muted)]">
              Each voter can submit up to{" "}
              <span className="font-medium text-[color:var(--color-foreground)]">
                {parsedLimit} {pluralize(parsedLimit, "topic", "topics")}
              </span>
              .
            </p>
          )}

          {usersOverCap > 0 && parsedLimit !== null && !Number.isNaN(parsedLimit) && (
            <p className="rounded-lg border border-[color:rgba(249,115,22,0.35)] bg-[color:rgba(249,115,22,0.1)] px-3 py-2 text-xs text-[color:rgb(251,146,60)]">
              {usersOverCap} {pluralize(usersOverCap, "user has", "users have")}{" "}
              already submitted more than {parsedLimit}{" "}
              {pluralize(parsedLimit, "topic", "topics")}. Their existing
              submissions will remain, and they won&apos;t be able to add more.
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3">
        {error ? (
          <p className="text-xs text-[color:var(--color-danger)]">{error}</p>
        ) : justSaved && !isDirty ? (
          <span className="text-xs text-[color:var(--color-success)]">
            {savedMode === "unlimited"
              ? "Saved — unlimited submissions"
              : `Saved — max ${savedLimit} per user`}
          </span>
        ) : null}
        <button
          type="button"
          onClick={handleSave}
          disabled={pending || !isDirty || !isValid}
          className="rounded-full bg-[color:var(--color-accent)] px-5 py-2 text-sm font-medium text-white hover:bg-[color:var(--color-accent-strong)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          {pending ? "Saving…" : "Save cap"}
        </button>
      </div>
    </div>
  );
}
