import assert from "node:assert/strict";
import test from "node:test";
import { getDefaultCardSettings, normalizeCardSettings } from "../src/data/mobileBanking.js";

test("card preference defaults and legacy migration support cards outside the demo catalog", () => {
  const defaults = getDefaultCardSettings("customer-created-card");
  assert.equal(defaults.on, true);
  assert.equal(defaults.contactless, true);
  assert.deepEqual(defaults.travelNotices, []);

  const normalized = normalizeCardSettings({
    "customer-created-card": { frozen: true, travel: false, alerts: false },
  });
  assert.equal(normalized["customer-created-card"].on, false);
  assert.equal(normalized["customer-created-card"].alerts, false);
  assert.deepEqual(normalized["customer-created-card"].travelNotices, []);
});
