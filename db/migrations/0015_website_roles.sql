CREATE TABLE "revoked_website" (
	"owner" text NOT NULL,
	"repo" text NOT NULL,
	"email" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "collaborator" ADD COLUMN "role" text DEFAULT 'manager' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "revoked_website_identity" ON "revoked_website" USING btree ("owner","repo","email");