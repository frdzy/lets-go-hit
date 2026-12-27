ALTER TABLE "Schedule" ADD COLUMN "endTimestamp" timestamp (3);--> statement-breakpoint
ALTER TABLE "Schedule" ADD COLUMN "walkOnCourtId" text;--> statement-breakpoint
ALTER TABLE "Schedule" ADD CONSTRAINT "Schedule_walkOnCourtId_CourtLocation_id_fk" FOREIGN KEY ("walkOnCourtId") REFERENCES "public"."CourtLocation"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "Schedule_walkOnCourtId_index" ON "Schedule" USING btree ("walkOnCourtId");--> statement-breakpoint
-- The calendar shows only schedules, so each reservation without one gets one, as a new reservation always did.
WITH "made" AS (
	INSERT INTO "Schedule" ("id", "beginTimestamp", "reservationId", "createdByUserId")
	SELECT gen_random_uuid()::text, "Reservation"."beginTimestamp", "Reservation"."id", "Reservation"."byUserId"
	FROM "Reservation"
	-- The old app can have left some whose account is gone.
	INNER JOIN "User" ON "User"."id" = "Reservation"."byUserId"
	WHERE NOT EXISTS (SELECT 1 FROM "Schedule" WHERE "Schedule"."reservationId" = "Reservation"."id")
	RETURNING "id", "createdByUserId"
)
INSERT INTO "Confirmation" ("id", "playerId", "status", "scheduleId")
SELECT gen_random_uuid()::text, "createdByUserId", 'confirmed', "id" FROM "made";
