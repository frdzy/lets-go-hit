ALTER TABLE "Schedule" ADD COLUMN "groupLinkHashes" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "Schedule" ADD COLUMN "groupLinkTimeZone" text;--> statement-breakpoint
ALTER TABLE "Schedule" ADD COLUMN "groupLinkRemoved" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
CREATE INDEX "Schedule_groupLinkHashes_index" ON "Schedule" USING gin ("groupLinkHashes");