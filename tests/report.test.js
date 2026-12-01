import test from "node:test";
import assert from "node:assert/strict";
import {toCsv,shiftLength,warsawMonth} from "../src/report.js";

test("CSV zachowuje polskie znaki, cytuje pola, neutralizuje formuły i rozróżnia otwarte zmiany", () => {
  const item = {employee_name:' =TEST("Ł";1)', started_at:"2024-10-27T00:30:00Z", ended_at:"2024-10-27T02:30:00Z",
    proofs:[{kind:"start", latitude:52, longitude:19, accuracy_m:8}]};
  const csv = toCsv([item,{...item,ended_at:null}]);
  assert.equal(shiftLength(item),"02:00:00");
  assert.equal(shiftLength({...item,ended_at:null}),"");
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes(`"' =TEST(""Ł"";1)"`));
  assert.ok(csv.includes("https://www.google.com/maps/search/?api=1&query=52%2C19"));
  assert.ok(csv.includes('"W pracy"'));
  assert.equal(warsawMonth(new Date("2024-09-30T22:00:00Z")),"2024-10");
});
