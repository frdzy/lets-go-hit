-- An unfinished invite feature of the RedwoodJS app left a table with this name in the live database.
-- Keep it under another name. Its shape is different, and no code reads it.
ALTER TABLE IF EXISTS "Invitation" RENAME TO "RedwoodInvitation";--> statement-breakpoint
CREATE TABLE "Invitation" (
	"id" text PRIMARY KEY NOT NULL,
	"confirmationId" text NOT NULL,
	"email" text NOT NULL,
	"hashedSecrets" text[] NOT NULL,
	"timeZone" text NOT NULL,
	"sent" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "Invitation_confirmationId_unique" UNIQUE("confirmationId")
);
--> statement-breakpoint
CREATE TABLE "InviteEmail" (
	"id" text PRIMARY KEY NOT NULL,
	"byUserId" text NOT NULL,
	"scheduleId" text NOT NULL,
	"email" text NOT NULL,
	"kind" text NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "Confirmation" ALTER COLUMN "playerId" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "Confirmation" ADD COLUMN "guestName" text;--> statement-breakpoint
ALTER TABLE "Confirmation" ADD COLUMN "confirmedAt" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "Schedule" ADD COLUMN "format" text DEFAULT 'either' NOT NULL;--> statement-breakpoint
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_confirmationId_Confirmation_id_fk" FOREIGN KEY ("confirmationId") REFERENCES "public"."Confirmation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "InviteEmail" ADD CONSTRAINT "InviteEmail_byUserId_User_id_fk" FOREIGN KEY ("byUserId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "Invitation_email_index" ON "Invitation" USING btree ("email");--> statement-breakpoint
CREATE INDEX "Invitation_hashedSecrets_index" ON "Invitation" USING gin ("hashedSecrets");--> statement-breakpoint
CREATE INDEX "InviteEmail_byUserId_createdAt_index" ON "InviteEmail" USING btree ("byUserId","createdAt");