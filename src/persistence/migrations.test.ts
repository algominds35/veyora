import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { aurelisShowroom } from "@/data/aurelis";

const MIGRATIONS = path.join(process.cwd(), "supabase/migrations");

/** The parts of a Supabase project that the migrations rely on. */
const SUPABASE_STUBS = `
  create role authenticated;
  create schema auth;
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('test.user_id', true), '')::uuid $$;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean);
  create table storage.objects (bucket_id text, name text);
  alter table storage.objects enable row level security;
`;

const OWNER_A = "00000000-0000-4000-8000-00000000000a";
const VIEWER_A = "00000000-0000-4000-8000-0000000000a2";
const OWNER_B = "00000000-0000-4000-8000-00000000000b";

describe("database migrations", () => {
  let db: PGlite;

  before(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_STUBS);
    for (const file of (await readdir(MIGRATIONS)).sort()) {
      const sql = await readFile(path.join(MIGRATIONS, file), "utf8");
      // gen_random_uuid() is built into Postgres; the extension is not bundled here.
      await db.exec(sql.replace(/create extension if not exists "pgcrypto";/, ""));
    }
    await db.exec(`
      grant usage on schema public, auth, storage to authenticated;
      grant all on all tables in schema public, storage to authenticated;
      insert into users (id, email, display_name) values
        ('${OWNER_A}', 'a@example.com', 'A'),
        ('${VIEWER_A}', 'viewer@example.com', 'Viewer'),
        ('${OWNER_B}', 'b@example.com', 'B');
      insert into organizations (id, name) values ('org-a', 'A'), ('org-b', 'B');
      insert into organization_memberships (organization_id, user_id, role) values
        ('org-a', '${OWNER_A}', 'owner'),
        ('org-a', '${VIEWER_A}', 'viewer'),
        ('org-b', '${OWNER_B}', 'owner');
      insert into developments (id, organization_id, slug, name, publication_status) values
        ('dev-a', 'org-a', 'a', 'A', 'draft'),
        ('dev-b', 'org-b', 'b', 'B', 'published');
    `);
  });

  after(async () => {
    await db.close();
  });

  async function asUser<T>(userId: string, work: () => Promise<T>): Promise<T> {
    await db.exec(`set test.user_id = '${userId}'; set role authenticated;`);
    try {
      return await work();
    } finally {
      await db.exec("reset role; reset test.user_id;");
    }
  }

  it("lets two developments use the same showroom entity ids", async () => {
    for (const [development, organization] of [["dev-a", "org-a"], ["dev-b", "org-b"]]) {
      await db.exec(`
        insert into buildings (id, organization_id, development_id, name)
          values ('building-1', '${organization}', '${development}', 'Tower');
        insert into floors (id, organization_id, development_id, building_id, level, label)
          values ('floor-10', '${organization}', '${development}', 'building-1', 10, 'Level 10');
      `);
    }
    const { rows } = await db.query("select id from floors where id = 'floor-10'");
    assert.equal(rows.length, 2);
  });

  it("stores a residence without inventing missing facts", async () => {
    await db.exec(`
      insert into residences (id, organization_id, development_id, unit_number)
        values ('residence-1', 'org-a', 'dev-a', '1A');
    `);
    const { rows } = await db.query<Record<string, unknown>>(
      "select floor_id, availability, price from residences where id = 'residence-1'",
    );
    assert.deepEqual(rows[0], { floor_id: null, availability: null, price: null });
  });

  it("shows members only their own organization, including published rows", async () => {
    const visible = await asUser(OWNER_A, () =>
      db.query<{ id: string }>("select id from developments"),
    );
    assert.deepEqual(visible.rows.map((row) => row.id), ["dev-a"]);
    const memberships = await asUser(OWNER_A, () =>
      db.query<{ organization_id: string }>("select organization_id from organization_memberships"),
    );
    assert.ok(memberships.rows.length > 0);
    assert.ok(memberships.rows.every((row) => row.organization_id === "org-a"));
  });

  it("lets editors write and keeps viewers read-only", async () => {
    const rename = "update developments set name = 'Renamed' where id = 'dev-a'";
    const viewer = await asUser(VIEWER_A, () => db.query(rename));
    assert.equal(viewer.affectedRows, 0);
    const owner = await asUser(OWNER_A, () => db.query(rename));
    assert.equal(owner.affectedRows, 1);
    const foreign = await asUser(OWNER_B, () => db.query(rename));
    assert.equal(foreign.affectedRows, 0);
    await assert.rejects(
      asUser(OWNER_B, () =>
        db.query(
          "insert into developments (id, organization_id, slug, name) values ('x', 'org-a', 'x', 'X')",
        ),
      ),
      /row-level security/,
    );
  });

  it("rebuilds the structured tables from the showroom configuration", async () => {
    await db.exec(`
      insert into developments (id, organization_id, slug, name) values ('dev-c', 'org-b', 'c', 'C');
    `);
    const count = async (table: string) =>
      (await db.query<{ total: number }>(
        `select count(*)::int as total from ${table} where development_id = 'dev-c'`,
      )).rows[0]!.total;
    const save = (config: unknown) =>
      db.query("update developments set showroom_config = $1 where id = 'dev-c'", [JSON.stringify(config)]);

    await save(aurelisShowroom);
    assert.equal(await count("residences"), aurelisShowroom.residences.length);
    assert.equal(await count("scenes"), aurelisShowroom.scenes.length);
    assert.ok((await count("hotspots")) > 0);

    await save({ ...aurelisShowroom, residences: [], rooms: [], floorPlans: [] });
    assert.equal(await count("residences"), 0);
    assert.equal(await count("floors"), aurelisShowroom.floors.length);
  });

  it("allows one running generation per development", async () => {
    const start = (id: string) =>
      db.query(
        "insert into generation_jobs (id, organization_id, development_id, status, stage) values ($1, 'org-a', 'dev-a', 'running', 'reading')",
        [id],
      );
    await start("job-1");
    await assert.rejects(start("job-2"), /generation_jobs_one_running_idx/);
    await db.exec("update generation_jobs set status = 'failed' where id = 'job-1'");
    await start("job-2");
  });

  it("publishes numbered copies that members, and only members, can read", async () => {
    const publish = (config: object) =>
      db.query<{ published_version: number }>("select * from publish_development('org-a', 'dev-a', $1, 'user')", [
        JSON.stringify(config),
      ]);
    assert.equal((await publish({ name: "one" })).rows[0]!.published_version, 1);
    assert.equal((await publish({ name: "two" })).rows[0]!.published_version, 2);
    const foreign = await db.query("select * from publish_development('org-b', 'dev-a', '{}', 'user')");
    assert.equal(foreign.rows.length, 0);

    const versions = "select version from publications where development_id = 'dev-a'";
    assert.equal((await asUser(OWNER_A, () => db.query(versions))).rows.length, 2);
    assert.equal((await asUser(OWNER_B, () => db.query(versions))).rows.length, 0);
    await assert.rejects(asUser(OWNER_A, () => publish({})), /permission denied/);
  });
});
