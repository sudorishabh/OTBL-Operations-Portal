#!/usr/bin/env node
/**
 * Makes an existing user a developer. Only a developer can make another one
 * in the portal, so the first is made here.
 *
 *   pnpm --filter @pkg/db make-developer -- someone@example.com
 *   pnpm --filter @pkg/db make-developer -- someone@example.com --role admin
 *
 * --role gives another role instead, such as admin to step a developer back.
 * The user is signed out everywhere, so their next sign-in carries the role.
 * The database comes from DATABASE_URL, else from apps/server/.env.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROLES = ["developer", "admin", "office_operator", "site_operator", "viewer"];

const args = process.argv.slice(2).filter((arg) => arg !== "--");
const roleAt = args.indexOf("--role");
const role = roleAt >= 0 ? args[roleAt + 1] : "developer";
// The first argument that is neither a flag nor the value after --role.
const email = args.find(
  (arg, index) => !arg.startsWith("--") && (roleAt < 0 || index !== roleAt + 1),
);

if (!email || !ROLES.includes(role)) {
  console.error(
    `Usage: make-developer <email> [--role ${ROLES.join("|")}]`,
  );
  process.exit(1);
}

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
if (!process.env.DATABASE_URL) {
  const { default: dotenv } = await import("dotenv");
  dotenv.config({
    path: path.resolve(scriptDir, "../../../apps/server/.env"),
    quiet: true,
  });
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL isn't set, and apps/server/.env doesn't give one.");
  process.exit(1);
}

const { default: mysql } = await import("mysql2/promise");
const conn = await mysql.createConnection({ uri: process.env.DATABASE_URL });
try {
  const [rows] = await conn.query(
    "SELECT id, name, role FROM users WHERE email = ?",
    [email.trim().toLowerCase()],
  );
  const user = rows[0];
  if (!user) {
    console.error(`No user has the email ${email}.`);
    process.exitCode = 1;
  } else if (user.role === role) {
    console.log(`${user.name} is already ${role}.`);
  } else {
    await conn.beginTransaction();
    await conn.query("UPDATE users SET role = ? WHERE id = ?", [role, user.id]);
    await conn.query("DELETE FROM sessions WHERE user_id = ?", [user.id]);
    await conn.commit();
    console.log(
      `${user.name} is now ${role} (was ${user.role}), and signed out everywhere.`,
    );
  }
} catch (error) {
  await conn.rollback().catch(() => {});
  console.error(error);
  process.exitCode = 1;
} finally {
  await conn.end();
}
