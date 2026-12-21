import { redirect } from "next/navigation";
import Link from "next/link";
import type { User } from "@supabase/supabase-js";
import { getAdminUser, isAdminConfigured } from "@/lib/admin";
import { createAdminClient } from "@/lib/supabase/server";
import { getActiveSession, type Phase } from "@/lib/session";
import { pluralize } from "@/lib/pluralize";
import { RESULTS_RUNNERS_UP_COUNT } from "@/lib/resultsDisplayConfig";
import {
  DEFAULT_ROUND1_VOTES,
  DEFAULT_ROUND2_NEGATIVE_VOTES,
  DEFAULT_ROUND2_VOTES,
  MAX_ROUND1_VOTES,
  MAX_ROUND2_NEGATIVE_VOTES,
  MAX_ROUND2_VOTES,
  MIN_ROUND1_VOTES,
  MIN_ROUND2_NEGATIVE_VOTES,
  MIN_ROUND2_VOTES,
} from "@/lib/votingConfig";
import {
  createSession,
  updateResultsPodiumCount,
  updateSheetUrl,
  updateSubmissionCap,
  deleteSubmission,
  promoteSubmissions,
} from "@/app/actions/admin";
import { formatTopicDisplay } from "@/lib/formatTopicDisplay";
import { AdminImport } from "./AdminImport";
import { DeadlineEditor } from "./DeadlineEditor";
import { LiveResults, type LiveResultsRow } from "./LiveResults";
import { TopicEditor } from "./TopicEditor";
import { VoteCountsEditor } from "./VoteCountsEditor";
import { VoterRollup, type VoterRow } from "./VoterRollup";
import { PhaseTransitionButtons } from "./PhaseTransitionButtons";

// Admin-side shape of a topic row from the `topics` table. AdminImport owns
// the Setup-phase editing UI, so outside of Setup the admin surface just uses
// this type for the live-results / voter-rollup loaders.
type AdminTopic = {
  id: string;
  topic_text: string;
  normalized_text: string;
  submitter: string;
  removed: boolean;
};

const PHASE_COPY: Record<Phase, string> = {
  setup: "Setup",
  submitting: "Submissions",
  round1: "Round 1",
  round2: "Round 2",
  results: "Results",
  archived: "Archived",
};

// Order: secondary / “back” actions first, primary advance last (right side).
const NEXT_ACTIONS: Record<Phase, { to: Phase; label: string }[]> = {
  setup: [
    { to: "submitting", label: "Open Submissions" },
  ],
  submitting: [
    { to: "setup", label: "Back to Setup" },
    { to: "round1", label: "Close submissions → Start Round 1" },
  ],
  round1: [
    { to: "submitting", label: "Reopen Submissions" },
    { to: "round2", label: "Close Round 1 → Open Round 2" },
  ],
  round2: [
    { to: "round1", label: "Reopen Round 1" },
    { to: "results", label: "Close Round 2 → Publish Results" },
  ],
  results: [
    { to: "round2", label: "Reopen Round 2" },
    { to: "archived", label: "Archive & Start Fresh" },
  ],
  archived: [],
};

// Phases where voters have been doing something worth surfacing on the admin
// dashboard (live tallies + voter rollup). Setup is pre-voting; archived is
// post-everything and intentionally minimal.
const VOTING_PHASES: readonly Phase[] = ["round1", "round2", "results"];

type SessionStats = {
  topic_count: number | null;
  r1_voter_count: number | null;
  r1_ballot_count: number | null;
  r2_voter_count: number | null;
  r2_ballot_count: number | null;
};

export default async function AdminPage() {
  if (!isAdminConfigured()) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-16">
        <h1 className="text-2xl font-semibold">Admin unavailable</h1>
        <p className="mt-2 text-[color:var(--color-muted)]">
          No admin emails are configured. Set the <code>ADMIN_EMAILS</code>{" "}
          environment variable to a comma-separated list of admin addresses and
          redeploy.
        </p>
      </div>
    );
  }

  const admin = await getAdminUser();
  if (!admin) redirect("/?admin_required=1");

  const session = await getActiveSession();
  const db = createAdminClient();

  const topics: AdminTopic[] = session
    ? (
      await db
        .from("topics")
        .select("id, topic_text, normalized_text, submitter, removed, created_at")
        .eq("session_id", session.id)
        .order("created_at", { ascending: true })
    ).data ?? []
    : [];
  const visibleTopics = topics.filter((t) => !t.removed);

  const stats: SessionStats | null = session
    ? ((
      await db
        .from("v_session_stats")
        .select(
          "topic_count, r1_voter_count, r1_ballot_count, r2_voter_count, r2_ballot_count",
        )
        .eq("session_id", session.id)
        .maybeSingle()
    ).data as SessionStats | null) ?? null
    : null;

  // Fetch submissions and user directory if applicable
  const submissions = session && session.phase === "submitting"
    ? (
      await db
        .from("submissions")
        .select("id, topic_text, normalized_text, user_id, created_at")
        .eq("session_id", session.id)
        .order("created_at", { ascending: false })
    ).data ?? []
    : [];

  const unimportedCount = session && session.phase === "submitting"
    ? submissions.filter(
      (s) => !visibleTopics.some((t) => t.normalized_text === s.normalized_text)
    ).length
    : 0;

  const { data: listing } = session
    ? await db.auth.admin.listUsers({ page: 1, perPage: 200 })
    : { data: null };
  const byId = new Map(listing?.users?.map((u) => [u.id, u]) ?? []);

  // Live tallies and voter rollup are only meaningful once voters are active.
  const showVotingData = session && VOTING_PHASES.includes(session.phase);
  const round1Rows: LiveResultsRow[] = showVotingData
    ? await fetchRound1Tallies(db, session.id, visibleTopics)
    : [];
  const showR2 = session && ["round2", "results"].includes(session.phase);
  const showTopicEditor = session && ["setup", "submitting", "round1", "round2"].includes(session.phase);
  const round2Rows: LiveResultsRow[] = showR2
    ? await fetchRound2Tallies(db, session.id, visibleTopics)
    : [];
  const voters: VoterRow[] = showVotingData
    ? await fetchVoterRollup(db, session.id, byId)
    : [];
  const r2VoteTotal = round2Rows.reduce((s, r) => s + r.value, 0);
  const r2PositiveTotal = round2Rows.reduce((s, r) => s + (r.positiveVotes ?? r.value), 0);
  const r2NegativeTotal = round2Rows.reduce((s, r) => s + (r.negativeVotes ?? 0), 0);
  const maxExistingR1Picks = voters.reduce((m, v) => Math.max(m, v.r1_picks), 0);
  const maxExistingR2Votes = voters.reduce((m, v) => Math.max(m, v.r2_votes), 0);
  const maxExistingR2Negatives = voters.reduce(
    (m, v) => Math.max(m, v.r2_downvotes ?? 0),
    0,
  );
  const r1VoterCount = voters.filter((v) => v.r1_picks > 0).length;
  const r2VoterCount = voters.filter(
    (v) => v.r2_votes > 0 || (v.r2_downvotes ?? 0) > 0,
  ).length;

  const r1ResultsEl = showVotingData && session ? (
    <LiveResults
      title={
        session.phase === "round1"
          ? "Round 1 — live results"
          : "Round 1 — final results"
      }
      caption={
        session.phase === "round1"
          ? `Updated every reload. Each voter makes ${session.round1_votes_per_user} ${pluralize(session.round1_votes_per_user, "pick", "picks")}; only topics with ≥ 1 pick move on to Round 2.`
          : "Final Round 1 results (sorted by picks made per topic)."
      }
      rows={round1Rows}
      unitSingular="pick made"
      unitPlural="picks made"
      accentVar="--color-accent"
      emptyMessage="No Round 1 picks made yet."
    />
  ) : null;

  const r2ResultsEl = showR2 && session ? (
    <LiveResults
      title={
        session.phase === "round2" ? "Round 2 — live results" : "Round 2 — final results"
      }
      caption={
        session.phase === "round2"
          ? session.round2_negative_votes_per_user > 0
            ? `Net score per topic across all Round 2 ballots (+${session.round2_votes_per_user} ${pluralize(session.round2_votes_per_user, "upvote", "upvotes")} and −${session.round2_negative_votes_per_user} ${pluralize(session.round2_negative_votes_per_user, "downvote", "downvotes")} per voter).`
            : `Total votes per topic across all Round 2 ballots. Each voter has ${session.round2_votes_per_user} ${pluralize(session.round2_votes_per_user, "vote", "votes")} to spend.`
          : `Final vote totals per topic (voters see the ${pluralize(
            session.results_podium_count,
            "leading topic",
            "leading topics",
          )} you set plus ${RESULTS_RUNNERS_UP_COUNT} runners up).`
      }
      rows={round2Rows}
      unitSingular="vote"
      unitPlural="votes"
      accentVar="--color-success"
      emptyMessage="No Round 2 votes yet."
    />
  ) : null;

  return (
    <div className="mx-auto w-full max-w-4xl px-6 py-10">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Admin</h1>
          <p className="mt-1 text-sm text-[color:var(--color-muted)]">
            Signed in as {admin.email}
          </p>
        </div>
        <Link
          href="/admin/history"
          className="text-xs text-[color:var(--color-muted)] hover:text-[color:var(--color-accent)] hover:underline"
        >
          View past sessions &rarr;
        </Link>
      </div>

      {!session ? (
        <section className="rounded-2xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] p-6">
          <h2 className="text-lg font-semibold">Start a new session</h2>
          <p className="mt-1 text-sm text-[color:var(--color-muted)]">
            Give this round of voting a name. You can paste the Google Sheet
            URL now or add it below once the session is created.
          </p>
          <form action={createSession} className="mt-4 flex flex-col gap-3">
            <label className="text-sm font-medium">
              Name
              <input
                required
                name="name"
                type="text"
                placeholder="Week of May 5th"
                className="mt-1 w-full rounded-lg border border-[color:var(--color-border)] bg-[color:var(--color-surface-elevated)] px-3 py-2 text-sm focus:border-[color:var(--color-accent)] focus:outline-none"
              />
            </label>

            <label className="text-sm font-medium">
              Leading topics on results page
              <input
                name="results_podium_count"
                type="number"
                min={1}
                max={50}
                defaultValue={12}
                className="mt-1 w-full rounded-lg border border-[color:var(--color-border)] bg-[color:var(--color-surface-elevated)] px-3 py-2 text-sm tabular-nums focus:border-[color:var(--color-accent)] focus:outline-none"
              />
              <span className="mt-1 block text-xs font-normal text-[color:var(--color-muted)]">
                Between 1 and 50. Voters also see the next {RESULTS_RUNNERS_UP_COUNT}{" "}
                runners up. You can change this later in admin.
              </span>
            </label>

            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-sm font-medium">
                Round 1 picks per voter
                <input
                  name="round1_votes_per_user"
                  type="number"
                  min={MIN_ROUND1_VOTES}
                  max={MAX_ROUND1_VOTES}
                  defaultValue={DEFAULT_ROUND1_VOTES}
                  className="mt-1 w-full rounded-lg border border-[color:var(--color-border)] bg-[color:var(--color-surface-elevated)] px-3 py-2 text-sm tabular-nums focus:border-[color:var(--color-accent)] focus:outline-none"
                />
                <span className="mt-1 block text-xs font-normal text-[color:var(--color-muted)]">
                  {MIN_ROUND1_VOTES}–{MAX_ROUND1_VOTES}. Default {DEFAULT_ROUND1_VOTES}.
                </span>
              </label>

              <label className="text-sm font-medium">
                Round 2 upvotes per voter
                <input
                  name="round2_votes_per_user"
                  type="number"
                  min={MIN_ROUND2_VOTES}
                  max={MAX_ROUND2_VOTES}
                  defaultValue={DEFAULT_ROUND2_VOTES}
                  className="mt-1 w-full rounded-lg border border-[color:var(--color-border)] bg-[color:var(--color-surface-elevated)] px-3 py-2 text-sm tabular-nums focus:border-[color:var(--color-accent)] focus:outline-none"
                />
                <span className="mt-1 block text-xs font-normal text-[color:var(--color-muted)]">
                  {MIN_ROUND2_VOTES}–{MAX_ROUND2_VOTES}. Default {DEFAULT_ROUND2_VOTES}.
                </span>
              </label>

              <label className="text-sm font-medium">
                Round 2 downvotes per voter
                <input
                  name="round2_negative_votes_per_user"
                  type="number"
                  min={MIN_ROUND2_NEGATIVE_VOTES}
                  max={MAX_ROUND2_NEGATIVE_VOTES}
                  defaultValue={DEFAULT_ROUND2_NEGATIVE_VOTES}
                  className="mt-1 w-full rounded-lg border border-[color:var(--color-border)] bg-[color:var(--color-surface-elevated)] px-3 py-2 text-sm tabular-nums focus:border-[color:var(--color-downvote)] focus:outline-none"
                />
                <span className="mt-1 block text-xs font-normal text-[color:var(--color-muted)]">
                  {MIN_ROUND2_NEGATIVE_VOTES}–{MAX_ROUND2_NEGATIVE_VOTES}. Default {DEFAULT_ROUND2_NEGATIVE_VOTES} (disabled).
                </span>
              </label>
            </div>
            <button
              type="submit"
              className="self-start rounded-full bg-[color:var(--color-accent)] px-5 py-2 text-sm font-medium text-white hover:bg-[color:var(--color-accent-strong)]"
            >
              Create session
            </button>
          </form>
        </section>
      ) : (
        <div className="flex flex-col gap-6">
          <section className="rounded-2xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold">{session.name}</h2>
                <p className="mt-1 text-sm text-[color:var(--color-muted)]">
                  Current phase:{" "}
                  <span className="font-medium text-[color:var(--color-foreground)]">
                    {PHASE_COPY[session.phase]}
                  </span>
                </p>
              </div>
              <PhaseTransitionButtons
                actions={NEXT_ACTIONS[session.phase]}
                topicsCount={visibleTopics.length}
                r1VotesCount={stats?.r1_ballot_count ?? 0}
              />
            </div>

            {stats ? (
              <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Stat label="Topics" value={stats.topic_count} />
                <Stat
                  label="R1 voters"
                  value={stats.r1_voter_count}
                  sub={
                    stats.r1_ballot_count != null
                      ? `${stats.r1_ballot_count} ${pluralize(
                        stats.r1_ballot_count,
                        "pick made",
                        "picks made",
                      )}`
                      : undefined
                  }
                />
                <Stat
                  label="R2 voters"
                  value={stats.r2_voter_count}
                  sub={
                    session.round2_negative_votes_per_user > 0
                      ? `+${r2PositiveTotal} / −${r2NegativeTotal} (${r2VoteTotal} net)`
                      : `${r2VoteTotal} ${pluralize(r2VoteTotal, "vote", "votes")} cast`
                  }
                />
              </dl>
            ) : null}
          </section>

          {/* Settings Section (collapsible details element) */}
          <details
            open={session.phase === "setup"}
            className="group border border-[color:var(--color-border)] rounded-2xl bg-[color:var(--color-surface)] overflow-hidden transition-all duration-200"
          >
            <summary className="flex items-center justify-between p-6 font-medium cursor-pointer select-none hover:bg-[color:var(--color-surface-elevated)]/40 transition-colors">
              <div className="flex items-center gap-2">
                <svg className="h-5 w-5 text-[color:var(--color-accent)]" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.324.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.43l-1.003.828c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.954.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.43l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28Z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                </svg>
                <span className="text-base font-semibold text-white">Session Settings</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs text-[color:var(--color-muted)] group-open:hidden">Click to expand</span>
                <span className="text-xs text-[color:var(--color-muted)] hidden group-open:inline">Click to collapse</span>
                <span className="text-[color:var(--color-muted)] transition-transform duration-200 group-open:rotate-180">
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
                  </svg>
                </span>
              </div>
            </summary>
            <div className="p-6 border-t border-[color:var(--color-border)] flex flex-col gap-6 bg-[color:var(--color-surface-elevated)]/20">
              {/* Round deadlines */}
              <section className="rounded-xl border border-[color:var(--color-border)] bg-[color:var(--color-surface-elevated)]/30 p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h4 className="text-sm font-semibold text-white">Round deadlines</h4>
                  <p className="text-xs text-[color:var(--color-muted)]">
                    Optional. Shown to voters as a target — voting still closes only when you advance the phase.
                  </p>
                </div>
                <div className="mt-4">
                  <DeadlineEditor
                    round1DeadlineAt={session.round1_deadline_at}
                    round2DeadlineAt={session.round2_deadline_at}
                    deadlineTimezone={session.deadline_timezone}
                  />
                </div>
              </section>

              {/* Ballot vote counts */}
              <section className="rounded-xl border border-[color:var(--color-border)] bg-[color:var(--color-surface-elevated)]/30 p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h4 className="text-sm font-semibold text-white">Ballot vote counts</h4>
                  <p className="text-xs text-[color:var(--color-muted)]">
                    Configure how many votes each participant must spend in Round 1 and Round 2.
                  </p>
                </div>
                <VoteCountsEditor
                  phase={session.phase}
                  round1VotesPerUser={session.round1_votes_per_user}
                  round2VotesPerUser={session.round2_votes_per_user}
                  round2NegativeVotesPerUser={session.round2_negative_votes_per_user}
                  maxExistingR1Picks={maxExistingR1Picks}
                  maxExistingR2Votes={maxExistingR2Votes}
                  maxExistingR2Negatives={maxExistingR2Negatives}
                  r1VoterCount={r1VoterCount}
                  r2VoterCount={r2VoterCount}
                />
              </section>

              {/* Results page layout */}
              <section className="rounded-xl border border-[color:var(--color-border)] bg-[color:var(--color-surface-elevated)]/30 p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h4 className="text-sm font-semibold text-white">Results page layout</h4>
                  <p className="text-xs text-[color:var(--color-muted)]">
                    Shown when you publish results (usually correlates to number of rounds). The next {RESULTS_RUNNERS_UP_COUNT} topics after the leading topics are shown as runners up.
                  </p>
                </div>
                <form
                  action={updateResultsPodiumCount}
                  className="mt-4 flex flex-wrap items-end gap-3"
                >
                  <label className="text-sm font-medium">
                    Leading topics (1–50)
                    <input
                      name="results_podium_count"
                      type="number"
                      min={1}
                      max={50}
                      defaultValue={session.results_podium_count}
                      required
                      className="mt-1 block w-32 rounded-lg border border-[color:var(--color-border)] bg-[color:var(--color-surface-elevated)] px-3 py-2 text-sm tabular-nums focus:border-[color:var(--color-accent)] focus:outline-none"
                    />
                  </label>
                  <button
                    type="submit"
                    className="rounded-lg border border-[color:var(--color-border)] bg-[color:var(--color-surface-elevated)] px-4 py-2 text-sm hover:border-[color:var(--color-accent)]"
                  >
                    Save
                  </button>
                </form>
              </section>

              {/* User submission cap */}
              {(session.phase === "setup" || session.phase === "submitting") && (
                <section className="rounded-xl border border-[color:var(--color-border)] bg-[color:var(--color-surface-elevated)]/30 p-5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h4 className="text-sm font-semibold text-white">User Submission Cap</h4>
                    <p className="text-xs text-[color:var(--color-muted)]">
                      Limits the number of suggestions a user can submit. Leave blank for unlimited.
                    </p>
                  </div>
                  <form
                    action={updateSubmissionCap}
                    className="mt-4 flex flex-wrap items-end gap-3"
                  >
                    <label className="text-sm font-medium">
                      Max submissions per user
                      <input
                        name="submission_cap"
                        type="number"
                        min={1}
                        defaultValue={session.submission_cap ?? ""}
                        placeholder="Unlimited"
                        className="mt-1 block w-32 rounded-lg border border-[color:var(--color-border)] bg-[color:var(--color-surface-elevated)] px-3 py-2 text-sm tabular-nums focus:border-[color:var(--color-accent)] focus:outline-none"
                      />
                    </label>
                    <button
                      type="submit"
                      className="rounded-lg border border-[color:var(--color-border)] bg-[color:var(--color-surface-elevated)] px-4 py-2 text-sm hover:border-[color:var(--color-accent)]"
                    >
                      Save Cap
                    </button>
                  </form>
                </section>
              )}

              {/* Google Sheets configuration (legacy) */}
              {session.phase === "setup" && (
                <>
                  <section className="rounded-xl border border-[color:var(--color-border)] bg-[color:var(--color-surface-elevated)]/30 p-5">
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-semibold text-white">Google Sheet</h4>
                      <span className="rounded-full border border-[color:rgba(249,115,22,0.25)] bg-[color:rgba(249,115,22,0.12)] px-2 py-0.5 text-[10px] font-medium text-[color:rgb(251,146,60)]">
                        Legacy
                      </span>
                    </div>
                    <form
                      action={updateSheetUrl}
                      className="mt-3 flex flex-col gap-2 sm:flex-row"
                    >
                      <input
                        required
                        name="sheet_url"
                        type="url"
                        defaultValue={session.sheet_url ?? ""}
                        placeholder="https://docs.google.com/spreadsheets/d/..."
                        className="flex-1 rounded-lg border border-[color:var(--color-border)] bg-[color:var(--color-surface-elevated)] px-3 py-2 text-sm focus:border-[color:var(--color-accent)] focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="rounded-lg border border-[color:var(--color-border)] px-4 py-2 text-sm hover:border-[color:var(--color-accent)]"
                      >
                        Save URL
                      </button>
                    </form>
                    <p className="mt-2 text-xs text-[color:var(--color-muted)]">
                      Sheet must be shared as &quot;Anyone with the link (Viewer)&quot;.
                      We only fetch from docs.google.com.
                    </p>
                  </section>

                  <AdminImport
                    sessionId={session.id}
                    sheetUrl={session.sheet_url}
                    existingTopics={visibleTopics.map((t) => ({
                      id: t.id,
                      topic_text: t.topic_text,
                      submitter: t.submitter,
                    }))}
                  />
                </>
              )}
            </div>
          </details>

          {/* Submissions Moderation Section (standalone card) */}
          {session.phase === "submitting" && (
            <section className="rounded-2xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] p-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[color:var(--color-border)] pb-4 mb-4">
                <div>
                  <h3 className="text-base font-semibold text-white">Topic Submissions Moderation</h3>
                  <p className="text-xs text-[color:var(--color-muted)] mt-0.5">
                    Review and delete suggestions. Click &quot;Import all submissions&quot; to copy them into the active topic list.
                  </p>
                </div>
                <form action={promoteSubmissions}>
                  <button
                    type="submit"
                    disabled={unimportedCount === 0}
                    className="rounded-full bg-[color:var(--color-accent)] px-5 py-2 text-sm font-medium text-white hover:bg-[color:var(--color-accent-strong)] disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
                  >
                    Import all submissions
                  </button>
                </form>
              </div>

              <div className="text-sm text-[color:var(--color-muted)] mb-4">
                {submissions.length} {pluralize(submissions.length, "submission", "submissions")} received.
              </div>

              {submissions.length === 0 ? (
                <p className="text-sm text-[color:var(--color-muted)] italic">
                  Waiting for users to submit topics...
                </p>
              ) : (
                <div className="max-h-[400px] overflow-y-auto pr-1">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[color:var(--color-border)] text-xs font-semibold uppercase tracking-wider text-[color:var(--color-muted)]">
                        <th className="py-2">Topic Text</th>
                        <th className="py-2">Submitter</th>
                        <th className="py-2 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[color:var(--color-border)] text-sm">
                      {submissions.map((sub) => {
                        const user = byId.get(sub.user_id);
                        const name = resolveName(user);
                        return (
                          <tr key={sub.id} className="hover:bg-[color:var(--color-surface-elevated)]/40">
                            <td className="py-3 pr-4 font-medium">{formatTopicDisplay(sub.topic_text)}</td>
                            <td className="py-3 text-[color:var(--color-muted)]">{name} ({user?.email ?? "—"})</td>
                            <td className="py-3 text-right">
                              <form action={deleteSubmission} className="inline">
                                <input type="hidden" name="id" value={sub.id} />
                                <button
                                  type="submit"
                                  className="text-xs text-[color:var(--color-danger)] hover:underline"
                                >
                                  Delete
                                </button>
                              </form>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* Standalone Live Results and Voter Rollup cards */}
          {showVotingData && (
            <>
              {["round2", "results"].includes(session.phase) ? (
                <>
                  {r2ResultsEl}
                  {r1ResultsEl}
                </>
              ) : (
                <>
                  {r1ResultsEl}
                  {r2ResultsEl}
                </>
              )}

              <VoterRollup
                voters={voters}
                round1Target={session.round1_votes_per_user}
                round2Target={session.round2_votes_per_user}
                round2NegativeTarget={session.round2_negative_votes_per_user}
              />
            </>
          )}

          {showTopicEditor ? (
            <TopicEditor
              topics={visibleTopics.map((t) => ({
                id: t.id,
                topic_text: t.topic_text,
                submitter: t.submitter,
              }))}
              sessionId={session.id}
              canAddTopic={["setup", "round1", "round2"].includes(session.phase)}
              defaultOpen={session.phase === "setup"}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  sub,
}: {
  label: string;
  value: number | null;
  sub?: string;
}) {
  return (
    <div className="rounded-xl border border-[color:var(--color-border)] bg-[color:var(--color-surface-elevated)] px-4 py-3">
      <dt className="text-xs uppercase tracking-wide text-[color:var(--color-muted)]">
        {label}
      </dt>
      <dd className="mt-1 text-2xl font-semibold tabular-nums">
        {value ?? 0}
      </dd>
      {sub ? (
        <p className="mt-0.5 text-[11px] text-[color:var(--color-muted)]">
          {sub}
        </p>
      ) : null}
    </div>
  );
}

// --- Data loaders ----------------------------------------------------------

type AdminDb = ReturnType<typeof createAdminClient>;

async function fetchRound1Tallies(
  db: AdminDb,
  sessionId: string,
  topics: AdminTopic[],
): Promise<LiveResultsRow[]> {
  const { data } = await db
    .from("round1_votes")
    .select("topic_id")
    .eq("session_id", sessionId);
  const counts = new Map<string, number>();
  for (const row of data ?? []) {
    counts.set(row.topic_id, (counts.get(row.topic_id) ?? 0) + 1);
  }
  return topics.map((t) => ({
    topic_id: t.id,
    topic_text: t.topic_text,
    submitter: t.submitter || null,
    value: counts.get(t.id) ?? 0,
  }));
}

async function fetchRound2Tallies(
  db: AdminDb,
  sessionId: string,
  topics: AdminTopic[],
): Promise<LiveResultsRow[]> {
  // Round 2 only operates on Round 1 survivors — topics that received at
  // least one Round 1 vote. Pull those IDs first so the chart doesn't list
  // topics that can't possibly accrue Round 2 votes.
  const { data: r1 } = await db
    .from("round1_votes")
    .select("topic_id")
    .eq("session_id", sessionId);
  const survivorIds = new Set<string>();
  for (const row of r1 ?? []) survivorIds.add(row.topic_id);

  const { data: r2 } = await db
    .from("round2_votes")
    .select("topic_id, weight")
    .eq("session_id", sessionId);
  const r2TotalsByTopic = new Map<string, number>();
  const r2PosByTopic = new Map<string, number>();
  const r2NegByTopic = new Map<string, number>();
  for (const row of r2 ?? []) {
    r2TotalsByTopic.set(
      row.topic_id,
      (r2TotalsByTopic.get(row.topic_id) ?? 0) + row.weight,
    );
    if (row.weight > 0) {
      r2PosByTopic.set(
        row.topic_id,
        (r2PosByTopic.get(row.topic_id) ?? 0) + row.weight,
      );
    } else if (row.weight < 0) {
      r2NegByTopic.set(
        row.topic_id,
        (r2NegByTopic.get(row.topic_id) ?? 0) + -row.weight,
      );
    }
  }

  return topics
    .filter((t) => survivorIds.has(t.id))
    .map((t) => ({
      topic_id: t.id,
      topic_text: t.topic_text,
      submitter: t.submitter || null,
      value: r2TotalsByTopic.get(t.id) ?? 0,
      positiveVotes: r2PosByTopic.get(t.id) ?? 0,
      negativeVotes: r2NegByTopic.get(t.id) ?? 0,
    }));
}

async function fetchVoterRollup(
  db: AdminDb,
  sessionId: string,
  byId: Map<string, User>,
): Promise<VoterRow[]> {
  const [{ data: r1 }, { data: r2 }] = await Promise.all([
    db.from("round1_votes").select("user_id").eq("session_id", sessionId),
    db
      .from("round2_votes")
      .select("user_id, weight")
      .eq("session_id", sessionId),
  ]);

  const r1Picks = new Map<string, number>();
  for (const row of r1 ?? []) {
    r1Picks.set(row.user_id, (r1Picks.get(row.user_id) ?? 0) + 1);
  }
  const r2VotesByUser = new Map<string, number>();
  const r2DownvotesByUser = new Map<string, number>();
  for (const row of r2 ?? []) {
    if (row.weight > 0) {
      r2VotesByUser.set(
        row.user_id,
        (r2VotesByUser.get(row.user_id) ?? 0) + row.weight,
      );
    } else if (row.weight < 0) {
      r2DownvotesByUser.set(
        row.user_id,
        (r2DownvotesByUser.get(row.user_id) ?? 0) + -row.weight,
      );
    }
  }

  const voterIds = new Set<string>([
    ...r1Picks.keys(),
    ...r2VotesByUser.keys(),
    ...r2DownvotesByUser.keys(),
  ]);
  if (voterIds.size === 0) return [];

  const rows: VoterRow[] = [];
  for (const id of voterIds) {
    const user = byId.get(id);
    rows.push({
      user_id: id,
      name: resolveName(user),
      email: user?.email ?? "—",
      r1_picks: r1Picks.get(id) ?? 0,
      r2_votes: r2VotesByUser.get(id) ?? 0,
      r2_downvotes: r2DownvotesByUser.get(id) ?? 0,
    });
  }
  return rows;
}

function resolveName(
  user: { email?: string; user_metadata?: Record<string, unknown> } | undefined,
): string {
  if (!user) return "Unknown voter";
  const meta = user.user_metadata ?? {};
  const full =
    typeof meta.full_name === "string" ? meta.full_name.trim() : "";
  if (full) return full;
  const name = typeof meta.name === "string" ? meta.name.trim() : "";
  if (name) return name;
  if (user.email) return user.email.split("@")[0];
  return "Unknown voter";
}
