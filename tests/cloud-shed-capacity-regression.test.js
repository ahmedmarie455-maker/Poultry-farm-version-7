const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const html = fs.readFileSync("index.html", "utf8");
const migration = fs.readFileSync(
  "supabase/migrations/20261208134550_allow_actual_cycle_count_within_current_shed_capacity.sql",
  "utf8"
);

test("cycle start uses current shed capacity, not planned flock size", () => {
  assert.match(migration, /select capacity_birds into v_capacity[\s\S]*from public\.sheds/i);
  assert.match(migration, /p_actual_initial_birds > v_capacity/);
  assert.doesNotMatch(migration, /p_actual_initial_birds > v_cycle\.planned_birds/);
  assert.match(migration, /planned_start_date[\s\S]*p_started_on < v_cycle\.planned_start_date/);
  assert.match(migration, /set search_path = pg_catalog, auth, pg_temp/);
  assert.match(migration, /revoke all on function public\.start_production_cycle\(uuid, date, integer\) from public/);
});

test("Staging UI exposes a role-gated positive-integer shed capacity editor", () => {
  assert.match(html, /async startCloudProductionCycle\(cycleId, startedOn, actualInitialBirds\)/);
  assert.match(html, /supabaseClient\.rpc\("start_production_cycle"/);
  assert.match(html, /عدد الطيور الفعلي/);
  assert.match(html, /العدد المخطط لا يقيّدك/);
  assert.match(html, /p_actual_initial_birds: birds/);
  assert.match(html, /async updateCloudShedCapacity\(shedId, capacityBirds\)/);
  assert.match(html, /\["owner","admin","farm_manager"\]/);
  assert.match(html, /update\(\{ capacity_birds: capacity \}\)/);
  assert.match(html, /سعات العنابر/);
  assert.match(html, /_openCloudShedCapacityModal/);
  assert.match(html, /Number\.isSafeInteger\(capacity\).*capacity<=0/);
});
