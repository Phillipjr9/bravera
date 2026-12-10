import { randomBytes, scryptSync } from "node:crypto";
import postgres from "postgres";

const { DATABASE_URL, BOOTSTRAP_STAFF_EMAIL, BOOTSTRAP_STAFF_PASSWORD } = process.env;
if (!DATABASE_URL || !BOOTSTRAP_STAFF_EMAIL || !BOOTSTRAP_STAFF_PASSWORD) {
  throw new Error("DATABASE_URL, BOOTSTRAP_STAFF_EMAIL and BOOTSTRAP_STAFF_PASSWORD are required.");
}
if (BOOTSTRAP_STAFF_PASSWORD.length < 12) throw new Error("Use a password of at least 12 characters.");
const sql = postgres(DATABASE_URL, { ssl: "require", max: 1 });
try {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(BOOTSTRAP_STAFF_PASSWORD, salt, 64).toString("hex");
  const rows = await sql`
    UPDATE staff_members SET password_hash = ${hash}, password_salt = ${salt}
    WHERE lower(email) = ${BOOTSTRAP_STAFF_EMAIL.trim().toLowerCase()}
      AND active = true AND password_hash IS NULL AND password_salt IS NULL
    RETURNING id
  `;
  if (rows.length !== 1) throw new Error("No uninitialized active staff account matched. Existing passwords are never overwritten.");
  console.log("Staff password initialized.");
} finally {
  await sql.end({ timeout: 5 });
}
