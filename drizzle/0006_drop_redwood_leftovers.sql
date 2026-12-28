-- What the RedwoodJS app left behind. Nothing reads it, and only a database from that app has it.
ALTER TABLE "User"
	DROP COLUMN IF EXISTS "hashedPassword",
	DROP COLUMN IF EXISTS "salt",
	DROP COLUMN IF EXISTS "resetToken",
	DROP COLUMN IF EXISTS "resetTokenExpiresAt",
	DROP COLUMN IF EXISTS "webAuthnChallenge";--> statement-breakpoint
ALTER TABLE "Confirmation"
	DROP COLUMN IF EXISTS "targetType",
	DROP COLUMN IF EXISTS "manualName",
	DROP COLUMN IF EXISTS "createdTime";--> statement-breakpoint
DROP TABLE IF EXISTS "UserCredential";--> statement-breakpoint
DROP TABLE IF EXISTS "RedwoodInvitation";
