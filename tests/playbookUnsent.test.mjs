import test from "node:test";
import assert from "node:assert/strict";
import { unsentPlaybookKeys } from "../js/playbook/unsentModel.js";

const store = obj => ({ getItem: k => (k in obj ? obj[k] : null) });

test("nothing unsent when the device matches the last sync", () => {
    const s = store({ "sb-playbook-roster": "A", "sb-playbook-synced": JSON.stringify({ "sb-playbook-roster": "A", "sb-playbook-boards": null }) });
    assert.deepEqual(unsentPlaybookKeys(s), {});
});

test("a change made since the last sync is unsent, including a removal", () => {
    const s = store({ "sb-playbook-roster": "B", "sb-playbook-synced": JSON.stringify({ "sb-playbook-roster": "A", "sb-playbook-boards": "X" }) });
    assert.deepEqual(unsentPlaybookKeys(s), { "sb-playbook-roster": "B", "sb-playbook-boards": null });
});

test("a key marked changed but missing from the snapshot still counts", () => {
    const s = store({ "sb-playbook-effort": "E", "sb-playbook-synced": "{}", "sb-playbook-times": JSON.stringify({ "sb-playbook-effort": 5 }) });
    assert.deepEqual(unsentPlaybookKeys(s), { "sb-playbook-effort": "E" });
});

test("unreadable bookkeeping and foreign keys are ignored", () => {
    assert.deepEqual(unsentPlaybookKeys(store({ "sb-playbook-synced": "{bad" })), {});
    assert.deepEqual(unsentPlaybookKeys(store({ "sb-playbook-synced": JSON.stringify({ "other": "x" }) })), {});
});
