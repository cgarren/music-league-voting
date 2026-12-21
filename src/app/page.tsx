import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import {
    getPublicSession,
    hasUserVotedInRound,
    type Phase,
} from "@/lib/session";
import { pluralize } from "@/lib/pluralize";
import {
    DEFAULT_ROUND1_VOTES,
    DEFAULT_ROUND2_NEGATIVE_VOTES,
    DEFAULT_ROUND2_VOTES,
} from "@/lib/votingConfig";
import { BrandMark } from "@/components/BrandMark";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";

type PhaseCopy = {
    badge: string;
    loggedIn: { headline: string; sub: string };
    loggedOut: { headline: string; sub: string };
    cta?: { href: string; label: string };
};

const COPY: Record<Phase, PhaseCopy> = {
    setup: {
        badge: "Next season pending",
        loggedIn: {
            headline: "The next season is being prepared",
            sub: "Topic submissions will open soon.",
        },
        loggedOut: {
            headline: "The next season is being prepared",
            sub: "Sign in with Google so you’re ready when submissions open.",
        },
    },
    submitting: {
        badge: "Submissions open",
        loggedIn: {
            headline: "Suggest topics",
            sub: "Submit topics you want to see in the upcoming season.",
        },
        loggedOut: {
            headline: "Submissions are open",
            sub: "Sign in with Google to suggest topics.",
        },
        cta: { href: "/submit", label: "Submit topics" },
    },
    round1: {
        badge: "Round 1 open",
        loggedIn: {
            headline: "Vote now",
            sub: "Browse the submissions and pick three you would like to see this season.",
        },
        loggedOut: {
            headline: "Round 1 is in progress",
            sub: "Sign in with Google to cast your ballot — you’ll pick your 3 favorite topics.",
        },
        cta: { href: "/vote/round1", label: "Cast Round 1 ballot" },
    },
    round2: {
        badge: "Round 2 open",
        loggedIn: {
            headline: "Vote now",
            sub: "Only a few topics from Round 1 survived. Spend 10 votes however you like.",
        },
        loggedOut: {
            headline: "Round 2 is in progress",
            sub: "Sign in with Google to cast your ballot — you’ll distribute 10 votes across the finalists.",
        },
        cta: { href: "/vote/round2", label: "Cast Round 2 ballot" },
    },
    results: {
        badge: "Results",
        loggedIn: {
            headline: "The results are in",
            sub: "See the leading topics and who submitted them.",
        },
        loggedOut: {
            headline: "Results are in",
            sub: "Sign in with Google to see the leading topics and who submitted them.",
        },
        cta: { href: "/results", label: "View results" },
    },
    archived: {
        badge: "Archived",
        loggedIn: {
            headline: "This session has been archived",
            sub: "Sit tight \u2014 the admin will start a new round soon.",
        },
        loggedOut: {
            headline: "This session has been archived",
            sub: "Sit tight \u2014 the admin will start a new round soon.",
        },
    },
};

function getPhaseCopy(
    phase: Phase,
    r1Votes: number,
    r2Votes: number,
    r2NegativeVotes: number,
): PhaseCopy {
    if (phase === "round1") {
        return {
            badge: "Round 1 open",
            loggedIn: {
                headline: "Vote now",
                sub: `Browse the submissions and pick ${r1Votes} ${pluralize(r1Votes, "topic", "topics")} you would like to see this season.`,
            },
            loggedOut: {
                headline: "Round 1 is in progress",
                sub: `Sign in with Google to cast your ballot — you’ll pick your ${r1Votes} favorite ${pluralize(r1Votes, "topic", "topics")}.`,
            },
            cta: { href: "/vote/round1", label: "Cast Round 1 ballot" },
        };
    }
    if (phase === "round2") {
        const hasNeg = r2NegativeVotes > 0;
        return {
            badge: "Round 2 open",
            loggedIn: {
                headline: "Vote now",
                sub: hasNeg
                    ? `Only a few topics from Round 1 survived. Spend ${r2Votes} ${pluralize(r2Votes, "upvote", "upvotes")} and ${r2NegativeVotes} ${pluralize(r2NegativeVotes, "downvote", "downvotes")} however you like.`
                    : `Only a few topics from Round 1 survived. Spend ${r2Votes} ${pluralize(r2Votes, "vote", "votes")} however you like.`,
            },
            loggedOut: {
                headline: "Round 2 is in progress",
                sub: hasNeg
                    ? `Sign in with Google to cast your ballot — you’ll distribute ${r2Votes} ${pluralize(r2Votes, "upvote", "upvotes")} and ${r2NegativeVotes} ${pluralize(r2NegativeVotes, "downvote", "downvotes")} across the finalists.`
                    : `Sign in with Google to cast your ballot — you’ll distribute ${r2Votes} ${pluralize(r2Votes, "vote", "votes")} across the finalists.`,
            },
            cta: { href: "/vote/round2", label: "Cast Round 2 ballot" },
        };
    }
    return COPY[phase];
}

export default async function Home({
    searchParams,
}: {
    searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
    const supabase = await createClient();
    const {
        data: { user },
    } = await supabase.auth.getUser();
    const session = await getPublicSession();
    const phaseCopy = session
        ? getPhaseCopy(
              session.phase,
              session.round1_votes_per_user ?? DEFAULT_ROUND1_VOTES,
              session.round2_votes_per_user ?? DEFAULT_ROUND2_VOTES,
              session.round2_negative_votes_per_user ??
                  DEFAULT_ROUND2_NEGATIVE_VOTES,
          )
        : null;
    const params = await searchParams;
    const authError = params.auth_error === "1";
    const adminRequired = params.admin_required === "1";

    const voteRound: "round1" | "round2" | null =
        session?.phase === "round1" || session?.phase === "round2"
            ? session.phase
            : null;
    const hasVoted =
        user && session && voteRound
            ? await hasUserVotedInRound(session.id, voteRound)
            : false;

    return (
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-6 py-16 text-center">
            {authError ? (
                <p className="mb-6 rounded-full border border-[color:var(--color-danger)]/40 bg-[color:var(--color-danger)]/10 px-4 py-1.5 text-xs text-[color:var(--color-danger)]">
                    Sign-in failed. Try again.
                </p>
            ) : null}
            {adminRequired ? (
                <p className="mb-6 rounded-full border border-[color:var(--color-border)] bg-[color:var(--color-surface)] px-4 py-1.5 text-xs text-[color:var(--color-muted)]">
                    Admin only area.
                </p>
            ) : null}

            {!session ? (
                <>
                    <span className="rounded-full border border-[color:var(--color-border)] bg-[color:var(--color-surface)] px-3 py-1 text-[11px] uppercase tracking-[0.2em] text-[color:var(--color-muted)]">
                        No active voting session
                    </span>
                    <h1 className="mt-6">
                        <BrandMark size="lg" />
                    </h1>
                    <p className="mt-4 max-w-lg text-base text-[color:var(--color-muted)]">
                        Vote to pick the next Music League topics. Come back
                        when the next season opens for voting.
                    </p>
                    {!user ? (
                        <div className="mt-10 flex flex-col items-center gap-2">
                            <GoogleSignInButton next="/" />
                            <p className="mt-1 text-xs text-[color:var(--color-muted)]">
                                Are you an admin? Sign in to get the voting
                                process started.
                            </p>
                        </div>
                    ) : null}
                </>
            ) : phaseCopy ? (
                <>
                    <span className="rounded-full border border-[color:var(--color-accent)]/40 bg-[color:var(--color-accent)]/10 px-3 py-1 text-[11px] uppercase tracking-[0.2em] text-[color:var(--color-accent)]">
                        {phaseCopy.badge}
                    </span>
                    <h1 className="mt-6 text-4xl font-semibold tracking-tight sm:text-5xl">
                        {
                            (user ? phaseCopy.loggedIn : phaseCopy.loggedOut)
                                .headline
                        }
                    </h1>
                    <p className="mt-4 max-w-xl text-base text-[color:var(--color-muted)]">
                        {(user ? phaseCopy.loggedIn : phaseCopy.loggedOut).sub}
                    </p>

                    <div className="mt-10">
                        {user ? (
                            phaseCopy.cta ? (
                                <Link
                                    href={phaseCopy.cta.href}
                                    className="inline-flex items-center justify-center rounded-full bg-[color:var(--color-accent)] px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-[color:var(--color-accent)]/30 transition-colors hover:bg-[color:var(--color-accent-strong)]"
                                >
                                    {voteRound && hasVoted
                                        ? voteRound === "round1"
                                            ? "Edit your Round 1 ballot"
                                            : "Edit your Round 2 ballot"
                                        : phaseCopy.cta.label}
                                </Link>
                            ) : null
                        ) : (
                            <div className="flex flex-col items-center gap-2">
                                <GoogleSignInButton next="/" />
                                <p className="mt-1 text-xs text-[color:var(--color-muted)]">
                                    We only use your Google email to ensure one
                                    vote per person.
                                </p>
                            </div>
                        )}
                    </div>
                </>
            ) : null}
        </div>
    );
}
