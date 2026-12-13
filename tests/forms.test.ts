import test from "node:test";
import assert from "node:assert/strict";
import { validateNewProject } from "../src/planner/forms";
import { errorKey } from "../src/planner/errors";
import { PlannerApiError } from "../src/api/plannerApi";

const base = { title: "Nytt bad", description: "", postcode: "", budgetFrom: "", budgetTo: "", desiredStart: "", standard: "STANDARD" as const };

test("new project: valid input becomes API fields; empty optional fields are null", () => {
  const r = validateNewProject({ ...base, postcode: "0150", budgetFrom: "150 000", budgetTo: "250000", desiredStart: "2027-03-01" });
  assert.equal(r.ok, true);
  if (r.ok) assert.deepEqual(r.fields, { title: "Nytt bad", description: null, postcode: "0150", budgetFromNok: 150000, budgetToNok: 250000, desiredStart: "2027-03-01", standard: "STANDARD" });
});

test("new project: errors for title, postcode, budget order, date format", () => {
  const r = validateNewProject({ ...base, title: " ", postcode: "15", budgetFrom: "300000", budgetTo: "100000", desiredStart: "01.03.2027" });
  assert.equal(r.ok, false);
  if (!r.ok) assert.deepEqual(r.errors, { title: "new.titleRequired", postcode: "new.postcodeInvalid", budgetTo: "new.budgetInvalid", desiredStart: "new.dateInvalid" });
});

test("error keys", () => {
  assert.equal(errorKey(new PlannerApiError("network_error", "", null)), "common.offline");
  assert.equal(errorKey(new PlannerApiError("version_conflict", "", 409)), "common.versionConflict");
  assert.equal(errorKey(new PlannerApiError("planner_disabled", "", 503)), "common.disabled");
  assert.equal(errorKey(new Error("whatever")), "common.error");
  assert.equal(errorKey(null), "common.error");
});
