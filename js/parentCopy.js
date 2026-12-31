/* ==========================================
   Southbound — a parent's copy of coach messages (pure)

   A player under 18 with their own account can add a parent's email to
   their profile (guardianEmail). Every message a coach sends them is then
   emailed to that parent too, and both sides are told so in the thread.
   A parent's own account ("my child") already gets the messages itself.
   Unit-tested in tests/coachExtras.test.mjs.
========================================== */

export const looksLikeEmail = v => typeof v === "string" && v.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

// { state: "on", email, name } | { state: "ask" } (under 18, no parent email) | null
export function parentCopy(record, year = new Date().getFullYear()) {
    if (!record || record.whoTrains === "child") return null;
    const age = Number(record.birthYear) ? year - Number(record.birthYear) : null;
    // Only the birth year is known, so the year they turn 18 still counts.
    if (looksLikeEmail(record.guardianEmail) && (age === null || age <= 18)) return { state: "on", email: record.guardianEmail, name: String(record.guardianName || "").trim() };
    return age !== null && age < 18 ? { state: "ask" } : null;
}

// The line above the thread. role: who is reading it.
export function copyLine(copy, role, playerFirst = "They") {
    if (!copy) return "";
    if (copy.state === "on") return role === "coach" ? `${copy.name || "Their parent"} gets an email copy of each message you send.` : `${copy.name || "Your parent"} gets an email copy of what your coach sends you.`;
    return role === "coach" ? `${playerFirst} is under 18 and there's no parent email yet. Ask for one in their profile, and the parent gets a copy of your messages.`
        : "Add a parent's email in your profile and they'll get a copy of what your coach sends you.";
}
