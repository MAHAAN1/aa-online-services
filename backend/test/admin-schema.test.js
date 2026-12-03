import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";

const sql = (path) => readFile(new URL("../db/" + path, import.meta.url), "utf8");
const migration = await sql("migrations/001_admin_sessions.sql");
let db;
before(async () => {
  db = new PGlite();
  // Minimal Supabase platform roles and bucket catalog for an isolated PostgreSQL database.
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema storage; create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint);`);
  await db.exec(await sql("new-supabase.sql"));
});
after(() => db.close());

test("duplicate legacy identities stop the migration atomically and preserve both records", async () => {
  await db.exec(`insert into public.admin_users(email,name,password_hash) values
    ('staff@example.invalid','Fixture A','test'),(' Staff@Example.Invalid ','Fixture B','test');`);
  await assert.rejects(db.exec(migration), /Duplicate staff email identities/);
  await db.exec("rollback");
  const result = await db.query("select email from public.admin_users order by email");
  assert.equal(result.rows.length, 2);
  assert.equal((await db.query("select count(*)::int as n from information_schema.columns where table_name='admin_users' and column_name='current_session_id'")).rows[0].n, 0);
  // The fixture owner identifies these as two different employees.
  await db.query("update public.admin_users set email = 'Second@Example.Invalid' where name = 'Fixture B'");
});

test("migration is rerunnable, canonical email is unique, and only the API service role can start a session", async () => {
  await db.exec(migration);
  await db.exec(migration);
  await assert.rejects(db.query("insert into public.admin_users(email,name,password_hash) values(' STAFF@example.invalid ','Fixture','test')"), /duplicate key/);
  assert.equal((await db.query("select email_key from public.admin_users where name='Fixture B'")).rows[0].email_key, "second@example.invalid");
  for (const role of ["anon", "authenticated"]) {
    assert.equal((await db.query("select has_function_privilege($1, 'public.start_admin_session(uuid,text,text,uuid)', 'execute') as allowed", [role])).rows[0].allowed, false);
    await db.exec(`set role ${role}`);
    await assert.rejects(db.query("select email from public.admin_users"), /permission denied/);
    await db.exec("reset role");
  }
  await db.exec("set role service_role");
  const { id } = (await db.query("select id from public.admin_users where email_key = 'staff@example.invalid'")).rows[0];
  const start = (hash, session) => db.query("select public.start_admin_session($1, $2, $3, $4) as ok", [id, 'staff@example.invalid', hash, session]);
  const session = randomUUID();
  assert.equal((await start('test', session)).rows[0].ok, true);
  assert.equal((await start('stale-credential', randomUUID())).rows[0].ok, false);
  const current = async () => (await db.query("select current_session_id from public.admin_users where id=$1", [id])).rows[0].current_session_id;
  assert.equal(await current(), session);
  await db.query("update public.admin_users set active=false where id=$1", [id]);
  assert.equal((await start('test', randomUUID())).rows[0].ok, false);
  await db.query("update public.admin_users set active=true where id=$1", [id]);
  assert.equal(await current(), null);
  await start('test', randomUUID());
  await db.query("update public.admin_users set password_hash='updated-fixture' where id=$1", [id]);
  assert.equal(await current(), null);
  await db.exec("reset role");
});

test("legacy cleanup runs only for staff infrastructure and legacy functions have fixed lookup paths", async () => {
  const hardening = await sql("migrations/002_legacy_function_access.sql");
  await db.exec(hardening);
  await db.exec(`create function public.delete_expired_files() returns void language plpgsql security definer as $$ begin return; end $$;
    create function public.update_service_application_timestamp() returns trigger language plpgsql as $$ begin return new; end $$;`);
  await db.exec(hardening);
  await db.exec(hardening);
  for (const role of ["anon", "authenticated", "service_role"]) {
    const { rows } = await db.query("select has_function_privilege($1, 'public.delete_expired_files()', 'execute') as allowed", [role]);
    assert.equal(rows[0].allowed, role === "service_role");
  }
  const { rows } = await db.query("select proconfig from pg_proc where oid in ('public.delete_expired_files()'::regprocedure, 'public.update_service_application_timestamp()'::regprocedure)");
  assert.ok(rows.every((row) => row.proconfig[0].startsWith("search_path=pg_catalog,")));
});
