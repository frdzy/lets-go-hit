CREATE TABLE "Account" (
	"id" text PRIMARY KEY NOT NULL,
	"accountId" text NOT NULL,
	"providerId" text NOT NULL,
	"userId" text NOT NULL,
	"accessToken" text,
	"refreshToken" text,
	"idToken" text,
	"accessTokenExpiresAt" timestamp with time zone,
	"refreshTokenExpiresAt" timestamp with time zone,
	"scope" text,
	"password" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "RateLimit" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"count" integer NOT NULL,
	"lastRequest" bigint NOT NULL,
	CONSTRAINT "RateLimit_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "Session" (
	"id" text PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"userId" text NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL,
	"ipAddress" text,
	"userAgent" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "Session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "Verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "User" ADD COLUMN "emailVerified" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "User" ADD COLUMN "image" text;--> statement-breakpoint
ALTER TABLE "User" ADD COLUMN "createdAt" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "User" ADD COLUMN "updatedAt" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "Account" ADD CONSTRAINT "Account_userId_User_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_User_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "Account_userId_index" ON "Account" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "Session_userId_index" ON "Session" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "Verification_identifier_index" ON "Verification" USING btree ("identifier");--> statement-breakpoint
-- NOT VALID: new rows must link to a row that exists. An old row with a broken link stays.
ALTER TABLE "Confirmation" ADD CONSTRAINT "Confirmation_playerId_User_id_fk" FOREIGN KEY ("playerId") REFERENCES "public"."User"("id") ON DELETE no action ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "Confirmation" ADD CONSTRAINT "Confirmation_scheduleId_Schedule_id_fk" FOREIGN KEY ("scheduleId") REFERENCES "public"."Schedule"("id") ON DELETE cascade ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "CourtLocation" ADD CONSTRAINT "CourtLocation_addedById_User_id_fk" FOREIGN KEY ("addedById") REFERENCES "public"."User"("id") ON DELETE set null ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_courtLocationId_CourtLocation_id_fk" FOREIGN KEY ("courtLocationId") REFERENCES "public"."CourtLocation"("id") ON DELETE no action ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_byUserId_User_id_fk" FOREIGN KEY ("byUserId") REFERENCES "public"."User"("id") ON DELETE no action ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "Schedule" ADD CONSTRAINT "Schedule_reservationId_Reservation_id_fk" FOREIGN KEY ("reservationId") REFERENCES "public"."Reservation"("id") ON DELETE set null ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "Schedule" ADD CONSTRAINT "Schedule_createdByUserId_User_id_fk" FOREIGN KEY ("createdByUserId") REFERENCES "public"."User"("id") ON DELETE no action ON UPDATE no action NOT VALID;--> statement-breakpoint
CREATE INDEX "Confirmation_playerId_index" ON "Confirmation" USING btree ("playerId");--> statement-breakpoint
CREATE INDEX "Confirmation_scheduleId_index" ON "Confirmation" USING btree ("scheduleId");--> statement-breakpoint
CREATE INDEX "Reservation_byUserId_index" ON "Reservation" USING btree ("byUserId");--> statement-breakpoint
CREATE INDEX "Reservation_courtLocationId_index" ON "Reservation" USING btree ("courtLocationId");--> statement-breakpoint
CREATE INDEX "Schedule_createdByUserId_index" ON "Schedule" USING btree ("createdByUserId");--> statement-breakpoint
CREATE INDEX "Schedule_reservationId_index" ON "Schedule" USING btree ("reservationId");--> statement-breakpoint
-- Sign-in compares small letters. Skips an address when two accounts would get the same one.
UPDATE "User" SET "email" = lower("email") WHERE "email" <> lower("email") AND NOT EXISTS (
	SELECT FROM "User" "other" WHERE "other"."id" <> "User"."id" AND lower("other"."email") = lower("User"."email")
);
