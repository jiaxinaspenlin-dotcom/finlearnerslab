/**
 * Diagnoses a Postgres connection string without revealing it.
 *
 * Prisma's P1013 ("provided database string is invalid") means the URL could not
 * be parsed — nothing was ever sent to the server, so it is a formatting problem.
 * This reports the SHAPE of the string and the specific things that commonly
 * break it, and never prints the password or the string itself.
 *
 *   node scripts/check-database-url.mjs "<connection string>"
 *   CHECK_URL='<connection string>' node scripts/check-database-url.mjs
 */
import { readFileSync } from "node:fs";

/** Reads one key out of .env without pulling the whole file into the environment. */
function fromDotEnv(key) {
  try {
    const line = readFileSync(".env", "utf8")
      .split("\n")
      .find((candidate) => candidate.trimStart().startsWith(`${key}=`));
    if (!line) return "";
    // Strip the key, then one matching pair of surrounding quotes.
    const value = line.slice(line.indexOf("=") + 1).trim();
    return /^(["\'])(.*)\1$/s.exec(value)?.[2] ?? value;
  } catch {
    return "";
  }
}

const raw =
  process.argv[2] ??
  process.env.CHECK_URL ??
  fromDotEnv("DIRECT_DATABASE_URL") ??
  "";

if (!raw) {
  console.error(
    "No connection string found.\n" +
      "  Pass it as an argument, set CHECK_URL, or put DIRECT_DATABASE_URL in .env",
  );
  process.exit(1);
}

const problems = [];
const note = (ok, label) => console.log(`  ${ok ? "ok  " : "BAD "} ${label}`);

console.log(`\nLength: ${raw.length} characters\n`);

// --- The things that actually cause P1013 --------------------------------
const wrapped = /^["']|["']$/.test(raw);
note(!wrapped, "no surrounding quotes");
if (wrapped) problems.push("Remove the surrounding quotes — they are shell syntax, not part of the URL.");

const psqlPrefix = /^\s*psql\s/i.test(raw);
note(!psqlPrefix, "no 'psql ' prefix");
if (psqlPrefix) problems.push("You copied Neon's psql COMMAND. Copy just the URL inside the quotes.");

const whitespace = /\s/.test(raw.trim());
note(!whitespace, "no spaces or line breaks inside");
if (whitespace) problems.push("The string contains whitespace — usually a line break from copying a wrapped line.");

const scheme = /^postgres(ql)?:\/\//.test(raw.trim());
note(scheme, "starts with postgresql:// or postgres://");
if (!scheme) problems.push("Prisma requires a postgresql:// or postgres:// scheme.");

// --- Shape, if it parses at all ------------------------------------------
try {
  const url = new URL(raw.trim());
  console.log("\nParsed shape:");
  console.log(`  scheme    ${url.protocol}`);
  console.log(`  host      ${url.hostname}`);
  console.log(`  port      ${url.port || "(default 5432)"}`);
  console.log(`  database  ${url.pathname.replace(/^\//, "") || "(none!)"}`);
  console.log(`  user      ${url.username ? "present" : "MISSING"}`);
  console.log(`  password  ${url.password ? `present (${url.password.length} chars)` : "MISSING"}`);
  console.log(`  params    ${url.search || "(none)"}`);

  console.log("\nFor Neon:");
  note(!url.hostname.includes("-pooler"), "direct host (no '-pooler') — required for migrations");
  if (url.hostname.includes("-pooler")) {
    problems.push("This is the POOLED host. Migrations need the direct one: delete '-pooler' from the hostname.");
  }
  note(url.search.includes("sslmode"), "sslmode present");
  if (!url.search.includes("sslmode")) problems.push("Neon needs ?sslmode=require appended.");
  note(Boolean(url.pathname.replace(/^\//, "")), "database name present");

  // A raw special character in the password is the classic silent breaker.
  const rawAuth = raw.trim().slice(raw.trim().indexOf("://") + 3).split("@")[0] ?? "";
  const rawPassword = rawAuth.includes(":") ? rawAuth.slice(rawAuth.indexOf(":") + 1) : "";
  const unescaped = /[@/?#[\]]/.test(rawPassword);
  note(!unescaped, "password has no unescaped @ / ? # [ ]");
  if (unescaped) {
    problems.push(
      "The password contains a character that must be percent-encoded: " +
        "@ → %40, / → %2F, ? → %3F, # → %23, [ → %5B, ] → %5D",
    );
  }
} catch (error) {
  console.log(`\n  URL could not be parsed: ${error.message}`);
  problems.push("The string is not a parseable URL — see the checks above.");
}

console.log(problems.length ? "\nProblems found:" : "\nNo formatting problems found.");
for (const problem of problems) console.log(`  • ${problem}`);
console.log();
