-- Inbox (16 Dec 2026): additive and idempotent.
-- hiddenAt: a student or parent removed this conversation from their own inbox. It comes
-- back when a new message arrives. Teachers' deletes remove the conversation for everyone.
ALTER TABLE "ThreadParticipant" ADD COLUMN IF NOT EXISTS "hiddenAt" TIMESTAMP(3);
