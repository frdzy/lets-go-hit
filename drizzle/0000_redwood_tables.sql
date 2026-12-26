-- The tables of the RedwoodJS app. A database from that app has them already, so this keeps them.
CREATE TABLE IF NOT EXISTS "Confirmation" (
	"id" text PRIMARY KEY NOT NULL,
	"playerId" text NOT NULL,
	"status" text,
	"scheduleId" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "CourtLocation" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"address" text,
	"notes" text,
	"addedById" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "Reservation" (
	"id" text PRIMARY KEY NOT NULL,
	"beginTimestamp" timestamp (3) NOT NULL,
	"endTimestamp" timestamp (3) NOT NULL,
	"courtLocationId" text NOT NULL,
	"byUserId" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "Schedule" (
	"id" text PRIMARY KEY NOT NULL,
	"beginTimestamp" timestamp (3) NOT NULL,
	"reservationId" text,
	"createdByUserId" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "User" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"name" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "User_email_key" ON "User" USING btree ("email");
