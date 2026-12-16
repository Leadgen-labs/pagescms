ALTER TABLE "client_invitation" ADD COLUMN "activated_at" timestamp;
--> statement-breakpoint
-- Preserve invitations that already granted access before payment gating.
UPDATE "client_invitation" SET "activated_at" = "accepted_at" WHERE "accepted_at" IS NOT NULL;
