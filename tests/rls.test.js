import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const migrations = new URL("../supabase/migrations/", import.meta.url);
const alice = "10000000-0000-4000-8000-000000000001";
const bob = "10000000-0000-4000-8000-000000000002";
const admin = "10000000-0000-4000-8000-000000000003";
const blocked = "10000000-0000-4000-8000-000000000004";
const firstShift = "20000000-0000-4000-8000-000000000001";
const secondShift = "20000000-0000-4000-8000-000000000002";

test("Migracja izoluje dane oraz zdjęcia i pilnuje podstawowych reguł zmiany", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  // Local stubs of the Supabase-managed objects used by the migration.
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create schema storage;
    create table auth.users(id uuid primary key, raw_app_meta_data jsonb, banned_until timestamptz);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create table storage.buckets(
      id text primary key, name text not null, public boolean, file_size_limit bigint, allowed_mime_types text[]
    );
    create table storage.objects(bucket_id text not null, name text not null, owner_id text);
    alter table storage.objects enable row level security;
    grant usage on schema auth, storage to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    grant select, insert, delete on storage.objects to anon, authenticated;
  `);
  for (const file of (await readdir(migrations)).filter(name => name.endsWith(".sql")).sort()) {
    await db.exec(await readFile(new URL(file, migrations), "utf8"));
  }
  await db.query("insert into auth.users values ($1), ($2), ($3), ($4)", [alice, bob, admin, blocked]);
  await db.query(`
    insert into public.profiles(id, display_name, role, is_active) values
      ($1,'Pracownik A','employee',true),
      ($2,'Pracownik B','employee',true),
      ($3,'Administrator','admin',true),
      ($4,'Konto wyłączone','employee',false)
  `, [alice, bob, admin, blocked]);
  await db.query("insert into public.shifts(id, employee_id) values ($1, $2), ($3, $4)",
    [firstShift, alice, secondShift, bob]);
  await db.query(`
    insert into public.evidence(shift_id,kind,request_id,latitude,longitude,accuracy_m,photo_path) values
      ($1,'start','30000000-0000-4000-8000-000000000001',52.1,19.2,8,'a.jpg'),
      ($2,'start','30000000-0000-4000-8000-000000000002',51.8,18.8,12,'b.jpg')
  `, [firstShift, secondShift]);
  await db.exec("insert into storage.objects values ('takt-evidence','a.jpg'), ('takt-evidence','b.jpg'), ('takt-evidence','orphan.jpg'), ('another-bucket','a.jpg')");

  const { rows: [bucket] } = await db.query("select public, allowed_mime_types from storage.buckets where id='takt-evidence'");
  assert.equal(bucket.public, false);
  assert.deepEqual(bucket.allowed_mime_types, ["image/jpeg"]);
  await assert.rejects(db.query("insert into public.shifts(employee_id) values($1)", [alice]), { code: "23505" });
  await assert.rejects(db.query(`
    insert into public.evidence(shift_id,kind,request_id,latitude,longitude,accuracy_m,photo_path)
    values ($1,'stop','30000000-0000-4000-8000-000000000001',52.1,19.2,8,'duplicate.jpg')
  `, [firstShift]), { code: "23505" });

  async function asAuthenticated(user) {
    await db.exec("set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user]);
  }
  async function results(query) {
    return (await db.query(query)).rows.map(row => row.value);
  }

  await asAuthenticated(alice);
  assert.deepEqual(await results("select id as value from public.profiles"), [alice]);
  assert.deepEqual(await results("select id as value from public.shifts"), [firstShift]);
  assert.deepEqual(await results("select photo_path as value from public.evidence"), ["a.jpg"]);
  assert.deepEqual(await results("select name as value from storage.objects"), ["a.jpg"]);
  await assert.rejects(db.query("update public.profiles set role='admin' where id=$1", [alice]), { code: "42501" });
  await assert.rejects(db.exec("insert into storage.objects values ('takt-evidence','new.jpg')"), { code: "42501" });

  await asAuthenticated(bob);
  assert.deepEqual(await results("select id as value from public.shifts"), [secondShift]);
  assert.deepEqual(await results("select name as value from storage.objects"), ["b.jpg"]);

  await asAuthenticated(admin);
  assert.deepEqual(await results("select id as value from public.profiles order by id"), [alice, bob, admin, blocked]);
  assert.deepEqual(await results("select photo_path as value from public.evidence order by photo_path"), ["a.jpg", "b.jpg"]);
  assert.deepEqual(await results("select name as value from storage.objects order by name"), ["a.jpg", "b.jpg"]);

  await asAuthenticated(blocked);
  assert.deepEqual(await results("select id as value from public.profiles"), []);
  assert.deepEqual(await results("select name as value from storage.objects"), []);
  await db.exec("reset role; set role anon");
  await assert.rejects(db.query("select * from public.shifts"), { code: "42501" });
  assert.deepEqual(await results("select name as value from storage.objects"), []);
  const key1 = "41000000-0000-4000-8000-000000000001";
  const key2 = "41000000-0000-4000-8000-000000000002";
  const key3 = "41000000-0000-4000-8000-000000000003";
  const record = (kind, key, shift = null) => db.query(
    "select public.record_shift_event($1,$2,$3,52,19,7) as shift", [kind, key, shift]);
  const upload = (who, key) => db.query(
    "insert into storage.objects(bucket_id,name,owner_id) values('takt-evidence',$1,$2)", [who + "/" + key + ".jpg", who]);
  await assert.rejects(record("start", key1), {code:"42501"});
  await asAuthenticated(alice);
  await assert.rejects(record("stop", key1, firstShift), /photo_required/);
  await assert.rejects(upload(bob, key1), {code:"42501"});
  await upload(alice, key1);
  await assert.rejects(record("stop", key1, secondShift), /shift_changed/);
  const closed = await record("stop", key1, firstShift);
  assert.equal(closed.rows[0].shift, firstShift);
  assert.equal((await record("stop", key1, firstShift)).rows[0].shift, firstShift);
  await upload(alice, key2);
  const newShift = (await record("start", key2)).rows[0].shift;
  assert.equal((await record("start", key2)).rows[0].shift, newShift);
  await upload(alice, key3);
  await assert.rejects(record("start", key3), /shift_changed/);
  await assert.rejects(record("stop", key3, firstShift), /shift_changed/);
  await record("stop", key3, newShift);
  const summary = await db.query("select count(*)::int as events, min(accuracy_m) as accuracy from public.evidence where shift_id=$1", [newShift]);
  assert.deepEqual(summary.rows, [{events:2, accuracy:7}]);
  assert.equal((await db.query("select ended_at >= started_at as ended from public.shifts where id=$1", [newShift])).rows[0].ended,true);
  await asAuthenticated(bob);
  assert.equal((await db.query("select id from public.evidence where shift_id=$1", [newShift])).rows.length,0);
  await asAuthenticated(bob);
  const capture = (kind,key,shift,local,when) => db.query(
    "select public.record_captured_shift($1,$2,$3,$4,52,19,8,$5) as id",[kind,key,shift,local,when]);
  const eventA = "42000000-0000-4000-8000-000000000001";
  const eventB = "42000000-0000-4000-8000-000000000002";
  const eventC = "42000000-0000-4000-8000-000000000003";
  const eventD = "42000000-0000-4000-8000-000000000004";
  await upload(bob,eventA);
  const now = (await db.query("select clock_timestamp() as t")).rows[0].t;
  const stopTime = new Date(new Date(now).getTime()).toISOString();
  await capture("stop",eventA,secondShift,null,stopTime);
  const nextTime = (await db.query("select clock_timestamp() as t")).rows[0].t.toISOString();
  await upload(bob,eventB);
  const started = (await capture("start",eventB,null,null,nextTime)).rows[0].id;
  assert.equal((await capture("start",eventB,null,null,nextTime)).rows[0].id,started);
  await upload(bob,eventC);
  assert.equal((await capture("stop",eventC,null,eventB,nextTime)).rows[0].id,started);
  assert.equal((await db.query("select count(*)::int as n from public.evidence where shift_id=$1 and received_at>=recorded_at and device_at=$2",[started,nextTime])).rows[0].n,2);
  await assert.rejects(capture("start",eventB,null,null,"2024-01-01"),/event_conflict/);
  await upload(bob,eventD);
  await assert.rejects(capture("start",eventD,null,null,"2100-01-01"),/invalid_clock/);
  assert.equal((await db.query("select public.discard_unlinked($1) as ok",[eventC])).rows[0].ok,false);
  await db.query("select public.discard_unlinked($1)",[eventD]);
  await assert.rejects(record("start",eventD),/event_discarded/);
  assert.equal((await db.query("delete from storage.objects where name=$1 returning name",[bob+"/"+eventD+".jpg"])).rows.length,1);
  assert.equal((await db.query("delete from storage.objects where name=$1 returning name",[bob+"/"+eventB+".jpg"])).rows.length,0);
  for (const account of [blocked, admin]) {
    await asAuthenticated(account);
    await assert.rejects(record("start", key3), {code:"42501"});
    await assert.rejects(upload(account, key3), {code:"42501"});
  }
  await db.exec("reset role");
  const created = "10000000-0000-4000-8000-000000000031";
  await db.query("insert into auth.users(id) values($1)",[created]);
  await db.query("update auth.users set raw_app_meta_data=$2 where id=$1",[created,{takt_employee_name:"Nowe konto"}]);
  assert.equal((await db.query("select display_name from public.profiles where id=$1",[created])).rows[0].display_name,"Nowe konto");
  await db.query("update auth.users set raw_app_meta_data=$2,banned_until='infinity' where id=$1",[created,{takt_employee_name:"Po edycji"}]);
  assert.deepEqual((await db.query("select role,display_name,is_active from public.profiles where id=$1",[created])).rows,
    [{role:"employee",display_name:"Po edycji",is_active:false}]);
  await db.query("update auth.users set banned_until=null where id=$1",[created]);
  assert.equal((await db.query("select is_active from public.profiles where id=$1",[created])).rows[0].is_active,true);
  await db.query(`
    insert into public.shifts(employee_id,started_at,ended_at) values
    ($1,'2024-09-30 21:59Z','2024-09-30 22:30Z'),
    ($1,'2024-09-30 22:00Z','2024-10-01 01:00Z'),
    ($2,'2024-10-31 22:59Z','2024-10-31 23:30Z'),
    ($2,'2024-10-31 23:00Z','2024-11-01 01:00Z')`,[alice,bob]);
  const history = (employee=null,time=null,id=null,n=50) =>
    db.query("select * from public.shift_history('2024-10-01',$1,$2,$3,$4)",[employee,time,id,n]);
  await asAuthenticated(alice);
  assert.equal((await history()).rows.length,1);
  assert.equal((await history(bob)).rows.length,0);
  await asAuthenticated(admin);
  const page = (await history(null,null,null,1)).rows[0];
  assert.equal(page.employee_id,bob);
  assert.equal((await history(null,page.started_at,page.id,1)).rows[0].employee_id,alice);
  assert.equal((await history(bob)).rows.length,1);
  await asAuthenticated(blocked);
  assert.equal((await history()).rows.length,0);

  await db.exec("reset role");
  const archive = (employee, removed) => db.query(
    "update auth.users set raw_app_meta_data=$2,banned_until=$3 where id=$1",
    [employee, {takt_removed:removed}, removed ? "infinity" : null]);
  const open = await db.query("insert into public.shifts(employee_id) values($1) returning id", [alice]);
  await assert.rejects(archive(alice,true), /cannot_archive_employee/);
  await db.query("update public.shifts set ended_at=now() where id=$1", [open.rows[0].id]);
  await archive(alice,true);
  await asAuthenticated(alice);
  assert.deepEqual(await results("select id as value from public.profiles"), []);
  assert.deepEqual(await results("select name as value from storage.objects"), []);
  await asAuthenticated(admin);
  assert.deepEqual((await db.query("select is_active, archived_at is not null as removed from profiles where id=$1", [alice])).rows,
    [{is_active:false,removed:true}]);
  assert.equal((await history(alice)).rows.length,1);
  await db.exec("reset role");
  await archive(alice,false);
  await asAuthenticated(alice);
  assert.equal((await history()).rows.length,1);
  assert.equal((await db.query("select archived_at from profiles where id=$1", [alice])).rows[0].archived_at,null);
});
