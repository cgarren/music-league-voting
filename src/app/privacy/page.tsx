import type { Metadata } from "next";
import { BackToHomeLink } from "@/components/BackToHomeLink";

export const metadata: Metadata = {
  title: "Privacy Policy · Music League Topic Voting",
  description:
    "How Music League Topic Voting collects, uses, and protects your information.",
};

const CONTACT_EMAIL = "help@vote.musicleaguewrapped.com";

export default function PrivacyPage() {
  return (
    <div className="mx-auto w-full max-w-2xl px-6 py-10">
      <header className="mb-8 text-center">
        <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
          Privacy Policy
        </h1>
        <p className="mt-2 text-xs text-[color:var(--color-muted)]">
          Effective December 27, 2026
        </p>
      </header>

      <div className="space-y-6 rounded-xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] p-6 text-sm leading-relaxed text-[color:var(--color-muted)] sm:p-8">
        <p>
          Music League Topic Voting is a small-group app for submitting, voting
          on, and publishing Music League season topics. Questions or requests
          can be sent to{" "}
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="text-[color:var(--color-foreground)] underline underline-offset-2 hover:text-[color:var(--color-accent)]"
          >
            {CONTACT_EMAIL}
          </a>
          .
        </p>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-[color:var(--color-foreground)]">
            Information we collect
          </h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong className="font-medium text-[color:var(--color-foreground)]">
                Google sign-in info:
              </strong>{" "}
              Your email address, display name, and an account identifier when
              you sign in with Google.
            </li>
            <li>
              <strong className="font-medium text-[color:var(--color-foreground)]">
                Topic submissions:
              </strong>{" "}
              Ideas you submit during the Submissions phase or write in during
              Round 1.
            </li>
            <li>
              <strong className="font-medium text-[color:var(--color-foreground)]">
                Votes:
              </strong>{" "}
              Your Round 1 picks and Round 2 vote allocations (including
              downvotes, if enabled for a session).
            </li>
            <li>
              <strong className="font-medium text-[color:var(--color-foreground)]">
                Admin-imported lists:
              </strong>{" "}
              If an admin imports topics from a Google Sheet, only topic text
              and submitter names are pulled in. Columns like timestamps, dates,
              or email addresses are skipped.
            </li>
            <li>
              <strong className="font-medium text-[color:var(--color-foreground)]">
                Essential cookies:
              </strong>{" "}
              Small sign-in cookies that keep you logged in, plus brief
              in-memory limits to prevent accidental rapid resubmits.
            </li>
          </ul>
          <p>
            We do not collect payment details, location data, contacts, or
            advertising identifiers.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-[color:var(--color-foreground)]">
            How we use it
          </h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              To sign you in, enforce one ballot per account per round, and
              apply any per-person submission limit.
            </li>
            <li>
              To spot duplicate topic ideas, keep voting blind during active
              rounds, and tally results.
            </li>
            <li>
              To credit topic submitters by display name (or the part of your
              email before @ if no name is set) once results are published.
            </li>
            <li>
              To restrict admin tools to authorized admin email addresses.
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-[color:var(--color-foreground)]">
            Who can see what
          </h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong className="font-medium text-[color:var(--color-foreground)]">
                Other signed-in members:
              </strong>{" "}
              Submitter names stay hidden on screen during Submissions, Round 1,
              and Round 2. Once Results are published, winning topics and
              runners-up display vote totals and the submitter’s name.
              Individual ballots are never shown to other voters.
            </li>
            <li>
              <strong className="font-medium text-[color:var(--color-foreground)]">
                Admins:
              </strong>{" "}
              Can view submitted topics alongside submitter names and email
              addresses for moderation, live and final topic totals, and a
              participation list showing each voter’s name, email, and number of
              votes cast per round. The admin dashboard does not display
              individual ballot choices, though votes are stored linked to
              accounts in our database.
            </li>
            <li>
              <strong className="font-medium text-[color:var(--color-foreground)]">
                Signed-out visitors:
              </strong>{" "}
              Only see the active session’s name, current phase, and general
              voting settings.
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-[color:var(--color-foreground)]">
            Services we use
          </h2>
          <p>
            We rely on a few trusted providers to run the app:
          </p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong className="font-medium text-[color:var(--color-foreground)]">
                Google
              </strong>{" "}
              for sign-in (and optionally Google Sheets for admin imports).
            </li>
            <li>
              <strong className="font-medium text-[color:var(--color-foreground)]">
                Supabase
              </strong>{" "}
              for authentication and database hosting.
            </li>
            <li>
              <strong className="font-medium text-[color:var(--color-foreground)]">
                Vercel
              </strong>{" "}
              for hosting the app and standard server logs.
            </li>
            <li>
              <strong className="font-medium text-[color:var(--color-foreground)]">
                Cloudflare Web Analytics
              </strong>{" "}
              (if enabled on the domain) for cookieless, aggregate traffic
              stats.
            </li>
          </ul>
          <p>
            We do not sell personal data or use third-party advertising
            trackers.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-[color:var(--color-foreground)]">
            Cookies &amp; browser storage
          </h2>
          <p>
            Only strictly necessary cookies are used to keep you signed in. We
            do not use advertising cookies or browser storage for tracking.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-[color:var(--color-foreground)]">
            Data retention &amp; deletion
          </h2>
          <p>
            Session data (submissions, topics, and votes) stays stored until an
            admin deletes the session. Deleting a session removes its associated
            submissions, topics, and votes.
          </p>
          <p>
            To request access to or deletion of your data, email{" "}
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="text-[color:var(--color-foreground)] underline underline-offset-2 hover:text-[color:var(--color-accent)]"
            >
              {CONTACT_EMAIL}
            </a>
            . Deleting your account removes your sign-in record, submissions,
            and votes; any topic you previously contributed stays in the session
            unlinked from your account, though its text-only submitter name
            remains unless an admin edits or removes it.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-[color:var(--color-foreground)]">
            Security
          </h2>
          <p>
            Access to votes, submissions, and admin actions is limited to
            authorized accounts, and submitter names stay hidden during active
            voting rounds.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-[color:var(--color-foreground)]">
            Changes
          </h2>
          <p>
            If this policy changes meaningfully, we will update the effective
            date at the top of this page.
          </p>
        </section>
      </div>

      <div className="mt-8 flex justify-center">
        <BackToHomeLink />
      </div>
    </div>
  );
}
