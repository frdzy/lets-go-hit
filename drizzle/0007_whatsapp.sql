CREATE TABLE "TeamPhone" (
	"id" text PRIMARY KEY NOT NULL,
	"teamId" text NOT NULL,
	"name" text NOT NULL,
	"phone" text,
	"whatsappPersonId" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "WhatsAppMessage" (
	"id" text PRIMARY KEY NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "WhatsAppPerson" (
	"id" text PRIMARY KEY NOT NULL,
	"phone" text,
	"metaUserId" text,
	"name" text NOT NULL,
	"lastWroteAt" timestamp with time zone NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "WhatsAppPerson_phone_unique" UNIQUE("phone"),
	CONSTRAINT "WhatsAppPerson_metaUserId_unique" UNIQUE("metaUserId")
);
--> statement-breakpoint
ALTER TABLE "Confirmation" ADD COLUMN "whatsappPersonId" text;--> statement-breakpoint
ALTER TABLE "TeamPhone" ADD CONSTRAINT "TeamPhone_teamId_Team_id_fk" FOREIGN KEY ("teamId") REFERENCES "public"."Team"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "TeamPhone" ADD CONSTRAINT "TeamPhone_whatsappPersonId_WhatsAppPerson_id_fk" FOREIGN KEY ("whatsappPersonId") REFERENCES "public"."WhatsAppPerson"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "TeamPhone_teamId_phone_index" ON "TeamPhone" USING btree ("teamId","phone");--> statement-breakpoint
CREATE UNIQUE INDEX "TeamPhone_teamId_whatsappPersonId_index" ON "TeamPhone" USING btree ("teamId","whatsappPersonId");--> statement-breakpoint
CREATE INDEX "WhatsAppMessage_createdAt_index" ON "WhatsAppMessage" USING btree ("createdAt");--> statement-breakpoint
ALTER TABLE "Confirmation" ADD CONSTRAINT "Confirmation_whatsappPersonId_WhatsAppPerson_id_fk" FOREIGN KEY ("whatsappPersonId") REFERENCES "public"."WhatsAppPerson"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "Confirmation_scheduleId_whatsappPersonId_index" ON "Confirmation" USING btree ("scheduleId","whatsappPersonId");