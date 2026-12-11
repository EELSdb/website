---
title: "0042. Review reminders for moderators"
description: "While anything is waiting for review, one moderator gets one email each weekday, and the moderators take turns."
adr:
  date: 2026-12-11
---

## Context

Submissions and instrument profile versions wait on the [moderation page](/admin/) until a moderator decides ([ADR 0012](/docs/adr/0012-submission-and-moderation/)). Moderators need to know when something is waiting.

Two things make a plain notice a bad fit:

- A contributor can submit many spectra in one session. An email for each submission would flood the moderators.
- If every moderator gets the same email, they all sign in, and all but the first find nothing to do.

## Decision

- A cron at 14:00 UTC on weekdays (`0 14 * * MON-FRI`, `MODERATOR_ROTA_CRON` in `worker/src/moderator-rota.ts`) checks the queue. That is 15:00 in Central Europe in winter and 16:00 in summer. There are no reminders on Saturday and Sunday; the queue waits for Monday.
- When nothing is waiting, nobody gets an email.
- When anything is waiting, one person gets one email that lists the pending submissions and pending instrument profile versions, longest wait first, with a link to each and a button to `/admin/`. Each submission shows its type, the submitter with their avatar and how many whole days it has been waiting. The wait counts from when it last entered the queue: `submissions.resubmitted_at` when the submitter corrected it after "changes requested", otherwise `created_at`. "Changes requested" does not count, because the submitter must act first.
- The email lists at most 20 items and counts the rest, so a bulk submission cannot push it past Gmail's clipping limit.
- It is an HTML email with a plain-text part. It uses the same page as the summary emails (`emailHtml` in `worker/src/email-summaries/render.ts`, [ADR 0039](/docs/adr/0039-summary-emails/)): logo, colours, dark mode and a 600px column. The admin alert below is plain text only.
- The people in the rotation are all users with the role `moderator` or `admin`, in order of user id, except those who are taken out or paused (below). The site setting row `moderator_rota_last` keeps the id of the last person whose turn it was. Each run starts with the next id after it, and goes back to the first id after the last one.
- The turn moves on every weekday while anything is waiting, whether or not the queue changed. When the queue empties, the pointer stays, so the next email after new submissions goes to the next person in order. The work spreads evenly over time.
- The email goes to the person's address as `MAIL_ADDRESS` in `worker/src/email.ts` selects it: confirmed, not marked undeliverable, primary first.
- A person with no such address, or whose send fails, is skipped, and the email goes to the next person in the same run. The admins then get an email that names each skipped person, says whether they had no address or the send failed, and links to their account, so they can fix the address or remove the role. The admin email uses the contact form's recipients ([ADR 0022](/docs/adr/0022-email-and-contact/)). If nobody in the rotation can receive the email, the admin email says so.
- When the daily email cap stops the send, the run stops and the turn stays, so the same person gets the email at the next run. The reminder keeps 10 emails of the cap in reserve, so the admin email about anyone skipped before it still goes out.
- The subject counts what is waiting: "submissions" or "instrument profiles" when only one kind waits, "items" when both do.
- Admins can take any moderator or admin out of the rotation, and put them back, on the account page (`/admin/users/{id}/`): `users.review_reminders`, 1 by default. Admins can also do this for their own account from their profile settings. The change is logged, and a person changed by another admin gets an email about it.
- Moderators and admins can pause their own reminders on Settings › Profile: they pick an end date from tomorrow to a year ahead (`users.review_paused_until`), and can resume early. The rotation includes them again on the end date. Each reminder has a "Pause these reminders" link to that setting.

## Consequences

- Moderators get at most one email a weekday from the queue, however many submissions arrive.
- A person on holiday who did not pause loses their turn: the queue stays one more day for the next person.
- A moderator who has not turned on required two-step sign-in still gets their turn. The link sends them to set it up first.
- The cron time is in UTC, so the local time moves by one hour with summer time.

## Alternatives considered

- **One email to every moderator for each submission.** Rejected: it floods the moderators after a large session, and they duplicate each other's work.
- **A digest to every moderator.** Rejected: everyone still signs in to find the queue already empty.
- **A permanent opt-out that moderators set themselves.** Rejected: everyone with the role shares the work. A pause has an end date, so nobody drops out by accident; only an admin can take someone out for good.
- **A cron time in local European time.** Workers crons run in UTC. A one-hour shift does not matter for a reminder.
