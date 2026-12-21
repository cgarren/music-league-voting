"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { pluralize } from "@/lib/pluralize";
import { MAX_ROUND1_VOTES, MAX_ROUND2_VOTES } from "@/lib/votingConfig";

// ----------------------- Round 1 ---------------------------------------------

// Round 1 ballots total exactly `sessions.round1_votes_per_user` distinct
// picks. The picks may be any combination of (a) topics from the imported list
// and (b) one user-submitted topic typed into the ballot's input. The actual
// ballot composition, dedupe, and topic creation all happen inside the
// SECURITY DEFINER RPC `submit_round1_ballot` so that the topic insert and the
// vote inserts share a single transaction.

const round1PayloadSchema = z.object({
  session_id: z.string().uuid(),
  topic_ids: z.array(z.string().uuid()).max(MAX_ROUND1_VOTES),
  user_topic_text: z
    .string()
    .max(100)
    .nullable()
    .optional()
    .transform((v) => {
      if (v == null) return null;
      const trimmed = v.trim();
      return trimmed.length === 0 ? null : trimmed;
    }),
});

/**
 * Replaces the caller's Round 1 ballot with exactly the session's required
 * number of distinct topics. Optionally accepts a `user_topic_text` — if
 * provided, a topic owned by the caller is upserted and counts as one of their
 * picks. The DB trigger `enforce_round1_cap` is still defense in depth; the
 * RPC enforces phase, dedupe, ballot count, and topic-membership in a single
 * transaction.
 */
export async function submitRound1Ballot(payload: {
  session_id: string;
  topic_ids: string[];
  user_topic_text?: string | null;
}): Promise<{ ok: true }> {
  const parsed = round1PayloadSchema.parse(payload);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Please sign in.");

  // Cheap per-user throttle. The user-topic path lets a signed-in voter
  // create rows in `topics`, so we don't want a runaway loop here even
  // though the RPC already dedupes against the user's own existing row.
  const limit = rateLimit(`r1_submit:${user.id}`, {
    capacity: 30,
    refillPerMinute: 30,
  });
  if (!limit.allowed) {
    throw new Error(
      `Too many ballot saves. Try again in ${Math.ceil((limit.retryAfterMs ?? 1000) / 1000)}s.`,
    );
  }

  const { data: session } = await supabase
    .from("sessions")
    .select("round1_votes_per_user")
    .eq("id", parsed.session_id)
    .maybeSingle();
  if (!session) throw new Error("Session not found.");
  if (parsed.topic_ids.length > session.round1_votes_per_user) {
    throw new Error(
      `Round 1 ballot cannot exceed ${session.round1_votes_per_user} ${pluralize(session.round1_votes_per_user, "topic", "topics")}.`,
    );
  }

  const { error } = await supabase.rpc("submit_round1_ballot", {
    p_session_id: parsed.session_id,
    p_topic_ids: parsed.topic_ids,
    p_user_topic_text: parsed.user_topic_text,
  });
  if (error) throw new Error(error.message);

  revalidatePath("/vote/round1");
  revalidatePath("/");
  return { ok: true };
}

// ----------------------- Round 2 ---------------------------------------------

// Round 2 ballots must assign exactly `sessions.round2_votes_per_user` votes
// total. Partial ballots are rejected so voters don't dilute their own
// influence. The DB trigger caps the upper bound; this action enforces the
// exact total too.

const round2PayloadSchema = z.object({
  session_id: z.string().uuid(),
  allocations: z
    .array(
      z.object({
        topic_id: z.string().uuid(),
        weight: z.number().int().min(0).max(MAX_ROUND2_VOTES),
      }),
    )
    .max(500),
});

/**
 * Replaces the caller's Round 2 allocations. Expects a full ballot
 * (topic_id + weight for every changed topic). Zero-weight entries are
 * deleted. Total vote weight must equal the session's configured total.
 */
export async function submitRound2Ballot(payload: {
  session_id: string;
  allocations: { topic_id: string; weight: number }[];
}): Promise<{ ok: true }> {
  const parsed = round2PayloadSchema.parse(payload);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Please sign in.");

  const { data: session } = await supabase
    .from("sessions")
    .select("round2_votes_per_user")
    .eq("id", parsed.session_id)
    .maybeSingle();
  if (!session) throw new Error("Session not found.");

  const requiredVotes = session.round2_votes_per_user;
  const totalWeight = parsed.allocations.reduce((s, a) => s + a.weight, 0);
  if (totalWeight !== requiredVotes) {
    throw new Error(
      `Round 2 ballot must assign exactly ${requiredVotes} ${pluralize(requiredVotes, "vote", "votes")}.`,
    );
  }

  // Simplest reliable approach given trigger-enforced caps: wipe then insert.
  const { error: delError } = await supabase
    .from("round2_votes")
    .delete()
    .eq("user_id", user.id)
    .eq("session_id", parsed.session_id);
  if (delError) throw new Error(delError.message);

  const nonZero = parsed.allocations.filter((a) => a.weight > 0);
  if (nonZero.length > 0) {
    const rows = nonZero.map((a) => ({
      user_id: user.id,
      topic_id: a.topic_id,
      session_id: parsed.session_id,
      weight: a.weight,
    }));
    const { error } = await supabase.from("round2_votes").insert(rows);
    if (error) throw new Error(error.message);
  }

  revalidatePath("/vote/round2");
  revalidatePath("/");
  return { ok: true };
}
