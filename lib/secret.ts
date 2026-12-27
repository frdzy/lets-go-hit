import { createHash, randomBytes } from "node:crypto";

/** For a link that needs no sign-in: 128 random bits, too many to guess. */
export const newSecret = () => randomBytes(16).toString("base64url");

/** The database holds only this, so nobody can make a link from it. A long random value needs no salt. */
export const hashSecret = (secret: string) => createHash("sha256").update(secret).digest("hex");
