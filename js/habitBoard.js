/* ==========================================
   Southbound — the Habits week board (pure: no DOM, no storage)

   What js/habits.js draws on "This week": the seven days around a date, each
   habit's dots for those days, and the summary card's words. Check-offs are
   the same "entries" ({ "YYYY-MM-DD": { habitId: true } }) every page reads.
   Unit-tested in tests/habitBoard.test.mjs.
========================================== */

import { shiftDay } from "./todayCues.js";
import { weekdayIndex, doneCount } from "./habitProgress.js";

const LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const dayOfMonth = key => Number(String(key).split("-")[2]);
const monthOf = key => MONTHS[Number(String(key).split("-")[1]) - 1];

/** The Monday-to-Sunday week that holds `anchor`: { key, letter, day, isToday, isFuture } x 7. */
export function weekDays(anchor, today) {
    const start = shiftDay(anchor, -weekdayIndex(anchor));
    return LETTERS.map((letter, i) => {
        const key = shiftDay(start, i);
        return { key, letter, day: dayOfMonth(key), isToday: key === today, isFuture: key > today };
    });
}

/** "This week", or "Dec 28 to Jan 3" for any other week. */
export function weekLabel(days, today) {
    if (days.some(d => d.key === today)) return "This week";
    const first = days[0].key, last = days[6].key;
    return `${monthOf(first)} ${dayOfMonth(first)} to ${monthOf(last)} ${dayOfMonth(last)}`;
}

/** One row per habit: its dots for the week and how many it was done. Future days are never "on". */
export function boardRows(entries, habits, days) {
    return (habits || []).map(habit => {
        const cells = days.map(d => ({ key: d.key, isToday: d.isToday, isFuture: d.isFuture, on: !d.isFuture && Boolean(entries?.[d.key]?.[habit.id]) }));
        return { habit, cells, count: cells.filter(c => c.on).length };
    });
}

/** "Ball Touches", "Ball Touches and Stretch", "Ball Touches, Stretch and 1 more". */
export function listNames(names) {
    if (names.length <= 2) return names.join(" and ");
    return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
}

/** The summary card for one day: { title, line, left, done, total, pct }. `label` turns a habit into its name. */
export function daySummary(entries, habits, day, label = h => h.name) {
    const list = habits || [];
    const total = list.length, done = doneCount(entries, day, list), left = total - done;
    const doneNames = list.filter(h => entries?.[day]?.[h.id]).map(label);
    let line;
    if (!total) line = "No habits yet. Add one in Edit list.";
    else if (!done) line = "Tap a dot in today's column to start.";
    else if (!left) line = "All done for today.";
    else line = `${left} to go. ${listNames(doneNames)} ${done === 1 ? "is" : "are"} done.`;
    return { title: `${done} of ${total} today`, line, left, done, total, pct: total ? Math.round(done / total * 100) : 0 };
}

export const streakText = n => `${n} day${n === 1 ? "" : "s"}`;
