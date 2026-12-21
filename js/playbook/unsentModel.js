// Southbound Playbook: which synced keys on this device the account hasn't got yet.
// js/auth.js keeps these aside when a session ends (sb-playbook-unsent), and js/playbook/cloud.js
// puts them back when the same account signs in again. Pure: storage is anything with getItem.
export function unsentPlaybookKeys(storage) {
    let snap = {}, times = {};
    try { snap = JSON.parse(storage.getItem("sb-playbook-synced") || "{}") || {}; } catch { /* unreadable: treat as empty */ }
    try { times = JSON.parse(storage.getItem("sb-playbook-times") || "{}") || {}; } catch { /* unreadable */ }
    const keys = {};
    for (const k of new Set([...Object.keys(snap), ...Object.keys(times)])) {
        if (!k.startsWith("sb-playbook-")) continue;
        const now = storage.getItem(k);
        if ((now ?? null) !== (snap[k] ?? null)) keys[k] = now;
    }
    return keys;
}
