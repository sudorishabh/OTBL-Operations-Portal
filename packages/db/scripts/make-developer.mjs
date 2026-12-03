#!/usr/bin/env node
/**
 * Makes a user a developer. Only a developer can make another one in the
 * portal, so the first is made here.
 *
 *   pnpm --filter @pkg/db make-developer -- someone@example.com
 *   pnpm --filter @pkg/db make-developer -- someone@example.com --password "Secret123"
 *   pnpm --filter @pkg/db make-developer -- someone@example.com --password "Secret123" --name "Someone"
 *   pnpm --filter @pkg/db make-developer -- someone@example.com --role admin
 *
 * Without an account for the email, --password creates one, named by --name
 * or else by the email. With an account, --password gives it a new password.
 * --role gives another role instead, such as admin to step a developer back.
 * The user is signed out everywhere, so their next sign-in carries the
 * change. The database comes from DATABASE_URL, else from apps/server/.env.
 */
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROLES = ["developer", "admin", "office_operator", "site_operator", "viewer"];
// As the API hashes them, in @pkg/auth.
const SALT_ROUNDS = 12;

const args = process.argv.slice(2).filter((arg) => arg !== "--");
const VALUE_FLAGS = ["--role", "--password", "--name"];
const optionOf = (flag) => {
  const at = args.indexOf(flag);
  return at >= 0 ? args[at + 1] : undefined;
};
const valueAt = new Set(
  VALUE_FLAGS.map((flag) => args.indexOf(flag))
    .filter((at) => at >= 0)
    .map((at) => at + 1),
);
// The first argument that is neither a flag nor a flag's value.
const email = args
  .find((arg, index) => !arg.startsWith("--") && !valueAt.has(index))
  ?.trim()
  .toLowerCase();
const role = optionOf("--role") ?? "developer";
const password = optionOf("--password");
const name = optionOf("--name");

const usage = () => {
  console.error(
    `Usage: make-developer <email> [--password <password>] [--name <name>] [--role ${ROLES.join("|")}]`,
  );
  process.exit(1);
};

if (!email || !email.includes("@") || !ROLES.includes(role)) usage();
for (const flag of VALUE_FLAGS) {
  if (args.includes(flag) && !optionOf(flag)) usage();
}

// The portal's own rule for passwords.
if (
  password !== undefined &&
  (password.length < 8 ||
    password.length > 128 ||
    !/[A-Z]/.test(password) ||
    !/[a-z]/.test(password) ||
    !/[0-9]/.test(password))
) {
  console.error(
    "The password needs 8 to 128 characters, with an uppercase letter, a lowercase letter and a number.",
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

// bcrypt comes with @pkg/auth, which hashes passwords for the API.
const hash = async (text) => {
  const requireFromAuth = createRequire(
    path.resolve(scriptDir, "../../auth/package.json"),
  );
  const bcrypt = requireFromAuth("bcrypt");
  return bcrypt.hash(text, SALT_ROUNDS);
};

// The code after the newest user's, such as USR-0008 after USR-0007.
const nextUserCode = async (conn) => {
  const [rows] = await conn.query(
    "SELECT code FROM users WHERE code LIKE 'USR-%' ORDER BY id DESC LIMIT 1 FOR UPDATE",
  );
  const last = rows[0] ? Number(String(rows[0].code).replace(/\D/g, "")) || 0 : 0;
  return `USR-${String(last + 1).padStart(4, "0")}`;
};

const { default: mysql } = await import("mysql2/promise");
const conn = await mysql.createConnection({ uri: process.env.DATABASE_URL });
try {
  const [rows] = await conn.query(
    "SELECT id, name, role FROM users WHERE email = ?",
    [email],
  );
  const user = rows[0];

  if (!user && password === undefined) {
    console.error(
      `No user has the email ${email}. Add --password "<password>" to create them as ${role}.`,
    );
    process.exitCode = 1;
  } else if (!user) {
    const displayName = name?.trim() || email.split("@")[0];
    const passwordHash = await hash(password);
    await conn.beginTransaction();
    const code = await nextUserCode(conn);
    const [created] = await conn.query(
      "INSERT INTO users (code, name, email, email_verified, role) VALUES (?, ?, ?, false, ?)",
      [code, displayName, email, role],
    );
    const userId = created.insertId;
    await conn.query(
      "INSERT INTO accounts (account_id, provider_id, user_id, password) VALUES (?, 'credential', ?, ?)",
      [String(userId), userId, passwordHash],
    );
    await conn.commit();
    console.log(
      `Created ${displayName} (${code}) as ${role}. Sign in with ${email} and the password given.`,
    );
  } else {
    const changes = [];
    await conn.beginTransaction();
    if (user.role !== role) {
      await conn.query("UPDATE users SET role = ? WHERE id = ?", [role, user.id]);
      changes.push(`is now ${role} (was ${user.role})`);
    }
    if (name?.trim()) {
      await conn.query("UPDATE users SET name = ? WHERE id = ?", [name.trim(), user.id]);
      changes.push(`is named ${name.trim()}`);
    }
    if (password !== undefined) {
      const passwordHash = await hash(password);
      const [updated] = await conn.query(
        "UPDATE accounts SET password = ? WHERE user_id = ? AND provider_id = 'credential'",
        [passwordHash, user.id],
      );
      if (updated.affectedRows === 0) {
        await conn.query(
          "INSERT INTO accounts (account_id, provider_id, user_id, password) VALUES (?, 'credential', ?, ?)",
          [String(user.id), user.id, passwordHash],
        );
      }
      changes.push("has a new password");
    }
    if (changes.length === 0) {
      await conn.rollback();
      console.log(`${user.name} is already ${role}.`);
    } else {
      await conn.query("DELETE FROM sessions WHERE user_id = ?", [user.id]);
      await conn.commit();
      console.log(`${user.name} ${changes.join(", ")}, and is signed out everywhere.`);
    }
  }
} catch (error) {
  await conn.rollback().catch(() => {});
  console.error(error);
  process.exitCode = 1;
} finally {
  await conn.end();
}
