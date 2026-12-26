-- What `prisma db push` made for the RedwoodJS app. Tests use it as the database to take over.
CREATE TABLE "Confirmation" (
    id text NOT NULL,
    "playerId" text NOT NULL,
    status text,
    "scheduleId" text NOT NULL
);
CREATE TABLE "CourtLocation" (
    id text NOT NULL,
    name text NOT NULL,
    address text,
    notes text,
    "addedById" text
);
CREATE TABLE "Reservation" (
    id text NOT NULL,
    "beginTimestamp" timestamp(3) without time zone NOT NULL,
    "endTimestamp" timestamp(3) without time zone NOT NULL,
    "courtLocationId" text NOT NULL,
    "byUserId" text NOT NULL
);
CREATE TABLE "Schedule" (
    id text NOT NULL,
    "beginTimestamp" timestamp(3) without time zone NOT NULL,
    "reservationId" text,
    "createdByUserId" text NOT NULL
);
CREATE TABLE "User" (
    id text NOT NULL,
    email text NOT NULL,
    name text DEFAULT ''::text NOT NULL,
    "hashedPassword" text DEFAULT ''::text NOT NULL,
    salt text DEFAULT ''::text NOT NULL,
    "resetToken" text,
    "resetTokenExpiresAt" timestamp(3) without time zone,
    "webAuthnChallenge" text
);
CREATE TABLE "UserCredential" (
    id text NOT NULL,
    "userId" text NOT NULL,
    "publicKey" bytea NOT NULL,
    transports text,
    counter bigint NOT NULL
);
ALTER TABLE ONLY "Confirmation"
    ADD CONSTRAINT "Confirmation_pkey" PRIMARY KEY (id);
ALTER TABLE ONLY "CourtLocation"
    ADD CONSTRAINT "CourtLocation_pkey" PRIMARY KEY (id);
ALTER TABLE ONLY "Reservation"
    ADD CONSTRAINT "Reservation_pkey" PRIMARY KEY (id);
ALTER TABLE ONLY "Schedule"
    ADD CONSTRAINT "Schedule_pkey" PRIMARY KEY (id);
ALTER TABLE ONLY "UserCredential"
    ADD CONSTRAINT "UserCredential_pkey" PRIMARY KEY (id);
ALTER TABLE ONLY "User"
    ADD CONSTRAINT "User_pkey" PRIMARY KEY (id);
CREATE UNIQUE INDEX "User_email_key" ON "User" USING btree (email);
CREATE UNIQUE INDEX "User_webAuthnChallenge_key" ON "User" USING btree ("webAuthnChallenge");
