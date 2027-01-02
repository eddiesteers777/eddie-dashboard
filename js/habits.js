/* ==========================================
   Southbound Habits

   Same underlying data as the old 75-Day page --
   'habits' and 'entries' in localStorage, same
   shapes -- just no longer bound to a fixed
   date range. Tracks indefinitely.
========================================== */

import { icon } from "./icons.js";
import { storedIcon, habitIconId } from "./habitIconSet.js";
import { habitIconHtml, attachIconSuggestions, iconForNewHabit, pickHabitIcon, useLineIcons } from "./habitIconPicker.js";
import { myHabits } from "./role.js";
import { faithKind } from "./faithSheets.js";
import { celebrateHabit, weekDots } from "./celebrate.js";
import { dayComplete as dayCompleteOn } from "./todayCues.js";
import { habitStreak, streakAtRisk, weekBar, recentCompletionPct as completionPct, ringValues } from "./habitProgress.js";
import { weekDays, weekLabel, boardRows, daySummary, streakText } from "./habitBoard.js";

// The Habits page draws line icons, like the rest of the app (Today and 75-Day keep the drawn tiles).
useLineIcons(true);

// Habits saved before icons existed have the emoji baked into the
// name itself (e.g. "🙏 Prayer") -- strip it so it isn't shown
// twice, and fall back to a generic icon since we don't know which
// one it used to be.
const EMOJI_PREFIX = /^\s*(?:\p{Extended_Pictographic}️?)\s*/u;

function habitLabel(h) {
    return h.name.replace(EMOJI_PREFIX, "").trim();
}

// The drawn Southbound icon (habit-icons/*.svg): the one picked for the
// habit, else the one its name suggests (js/habitIconSet.js).
function habitIcon(h, options) {
    return habitIconHtml(h, options);
}

let habits = [];
let entries = {};
let currentView = "today";
let selectedDate = todayStr();
let openDay = null; // the day whose habits are showing (null = pick the newest, "" = all closed)
let calendarMonth = new Date();
calendarMonth.setDate(1);

/* ==========================================
   Date helpers (UTC-anchored on purpose, same
   convention the original page used -- both
   parsing and formatting go through UTC, so
   they stay consistent with each other and
   never drift by a day)
========================================== */

function toDate(s) {
    const [y, m, d] = s.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d));
}

function toStr(d) {
    return d.toISOString().slice(0, 10);
}

function addDays(s, n) {
    const d = toDate(s);
    d.setUTCDate(d.getUTCDate() + n);
    return toStr(d);
}

function fmtNice(s) {
    const d = toDate(s);
    return d.toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        timeZone: "UTC"
    });
}

function todayStr() {
    const d = new Date();
    return toStr(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())));
}

function escapeHtml(value) {
    return String(value ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}

/* ==========================================
   Persistence -- same keys, same shapes as
   the old page, so nothing already stored is
   ever lost or duplicated.
========================================== */

function loadData() {
    // Saved, else the account's starting list (js/role.js). A fresh copy each
    // time: the page edits habits in place.
    habits = myHabits();

    try {
        const e = localStorage.getItem("entries");
        entries = e ? JSON.parse(e) : {};
    } catch {
        entries = {};
    }
}

function saveHabits() {
    localStorage.setItem("habits", JSON.stringify(habits));

    import("./cloudSync.js")
        .then(({ pushToCloud }) => pushToCloud())
        .catch(() => {});
}

function saveEntries() {
    localStorage.setItem("entries", JSON.stringify(entries));

    import("./cloudSync.js")
        .then(({ pushToCloud }) => pushToCloud())
        .catch(() => {});
}

/* ==========================================
   Core habit logic (same as the original page)
========================================== */

function isChecked(date, habitId) {
    return !!(entries[date] && entries[date][habitId]);
}

function toggleCheck(date, habitId) {
    if (!entries[date]) {
        entries[date] = {};
    }

    entries[date][habitId] = !entries[date][habitId];

    if (!entries[date][habitId]) {
        delete entries[date][habitId];
    }

    saveEntries();
}

function dayComplete(date) {
    if (habits.length === 0) {
        return false;
    }

    return habits.every(h => isChecked(date, h.id));
}

function dayPct(date) {
    if (habits.length === 0) {
        return 0;
    }

    const complete = habits.filter(h => isChecked(date, h.id)).length;
    return Math.round((complete / habits.length) * 100);
}

/* ==========================================
   Streak & rolling completion -- rewritten to
   walk backward through real calendar dates
   instead of indexing into a fixed-length
   array, since there's no fixed end anymore.
========================================== */

function currentStreak() {
    return habitStreak(entries, habits, todayStr());
}

function recentCompletionPct(days = 30) {
    return completionPct(entries, habits, todayStr(), days);
}

/* ==========================================
   The summary card: today's count, the streak,
   the last 30 days and the full days this week.
   The streak is the page's own (js/todayCues.js);
   a cue shows only when a real streak is at risk.
========================================== */

function renderHero() {
    const today = todayStr();
    const sum = daySummary(entries, habits, today, habitLabel);

    const dateEl = document.getElementById("habitsDate");
    if (dateEl) dateEl.textContent = toDate(today).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });

    const title = document.getElementById("habitsSumTitle");
    if (title) { title.textContent = sum.title; title.classList.remove("sb-wait"); }
    const line = document.getElementById("habitsSumLine");
    if (line) line.textContent = sum.line;

    const bar = document.getElementById("habitsProgress");
    if (bar) {
        bar.setAttribute("aria-valuenow", String(sum.pct));
        bar.setAttribute("aria-valuetext", `${sum.done} of ${sum.total} done`);
        bar.firstElementChild.style.width = `${sum.pct}%`;
    }

    const streakEl = document.getElementById("habitsStreakValue");
    if (streakEl) streakEl.textContent = streakText(currentStreak());

    const completionEl = document.getElementById("habitsCompletionValue");
    if (completionEl) {
        const pct = recentCompletionPct(30);
        completionEl.textContent = pct === null ? "--" : `${pct}%`;
    }

    const count = document.getElementById("habitsWeekCount");
    if (count) count.textContent = `${weekBar(entries, habits, today).completeDays} of 7`;

    const cue = document.getElementById("habitsWeekCue");
    if (cue) {
        const atRisk = streakAtRisk(entries, habits, today);
        cue.hidden = !atRisk;
        cue.textContent = atRisk ? `${atRisk} day streak. Finish today's habits to keep it.` : "";
    }

    publishRings();
}

// The page drawing's three rings follow real progress: today, this week, last 30 days.
function publishRings() {
    const values = ringValues(entries, habits, todayStr());

    document.documentElement.dataset.sbHabitRings = values.map(v => v.toFixed(3)).join(",");
    window.dispatchEvent(new CustomEvent("sb-habit-rings"));
}

/* ==========================================
   This week: one row per habit, one dot per
   day, Monday to Sunday. Each day is a dropdown; tapping a habit ticks
   that habit for that day (a past day too);
   future days are closed. The week follows
   selectedDate, so the arrows step by seven.
========================================== */

const longDay = key => toDate(key).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

function renderToday(justOn = null) {
    const board = document.getElementById("habitsBoard");

    if (!board) {
        return;
    }

    const today = todayStr();
    const days = weekDays(selectedDate, today);

    const label = document.getElementById("habitsDayLabel");
    if (label) {
        label.textContent = weekLabel(days, today);
        label.classList.remove("sb-wait");
    }
    const thisWeekBtn = document.getElementById("habitsTodayBtn");
    if (thisWeekBtn) thisWeekBtn.hidden = days.some(d => d.isToday);
    const nextBtn = document.getElementById("habitsNextDay");
    if (nextBtn) nextBtn.disabled = days.some(d => d.isToday);

    if (!habits.length) {
        board.innerHTML = `
            <div class="habits-empty-note">
                No habits yet — add one in Edit list.
            </div>
        `;
        return;
    }

    // Newest day first; a day that hasn't happened yet is left out.
    const shown = days.filter(d => !d.isFuture).reverse();
    if (openDay !== "" && !shown.some(d => d.key === openDay)) openDay = shown[0]?.key || null; // "" = the person closed them all
    const perDay = Object.fromEntries(shown.map(d => [d.key, habits.filter(h => entries?.[d.key]?.[h.id]).length]));
    const names = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

    board.innerHTML = shown.map(d => {
        const open = d.key === openDay;
        const done = perDay[d.key];
        const pct = Math.round(done / habits.length * 100);
        const title = d.isToday ? "Today" : names[toDate(d.key).getUTCDay()];
        const sub = toDate(d.key).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
        const items = open ? `<div class="hb-items" id="hbDay-${d.key}">${habits.map(habit => {
            const on = Boolean(entries?.[d.key]?.[habit.id]);
            const pop = on && justOn && d.key === justOn.date && habit.id === justOn.id;
            return `<button type="button" class="hb-item${on ? " on" : ""}${pop ? " just-on" : ""}" data-toggle-habit="${habit.id}" data-date="${d.key}" aria-pressed="${on}" aria-label="${escapeHtml(habitLabel(habit))}, ${longDay(d.key)}${on ? ", done" : ""}">
                ${habitIcon(habit)}<span class="hb-name">${escapeHtml(habitLabel(habit))}</span><i class="hb-tick">${on ? icon("check") : ""}</i></button>`;
        }).join("")}</div>` : "";
        return `<section class="hb-day${d.isToday ? " td" : ""}${open ? " open" : ""}">
            <button type="button" class="hb-dh" data-open-day="${d.key}" aria-expanded="${open}" ${open ? `aria-controls="hbDay-${d.key}"` : ""}>
                <span class="hb-dn"><b>${title}</b><small>${sub}</small></span>
                <span class="hb-bar" aria-hidden="true"><i style="--p:${pct}%"></i></span>
                <span class="hb-ct">${done} of ${habits.length}</span>
                <svg class="hb-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
            </button>${items}</section>`;
    }).join("");
}

/* ==========================================
   Calendar panel -- month grid, same visual
   language as the Running page's Month view
========================================== */

function renderCalendar() {
    const label = document.getElementById("habitsCalLabel");
    const grid = document.getElementById("habitsCalGrid");

    if (!grid) {
        return;
    }

    if (label) {
        label.textContent = calendarMonth.toLocaleDateString(undefined, {
            month: "long",
            year: "numeric"
        });
    }

    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const startOffset = firstDay.getDay() === 0 ? 6 : firstDay.getDay() - 1;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const today = todayStr();

    const cells = [];

    for (let i = 0; i < startOffset; i++) {
        cells.push(`<div class="habits-cal-cell empty"></div>`);
    }

    for (let d = 1; d <= daysInMonth; d++) {
        const localDate = new Date(year, month, d);
        // Build the date string from local components (not
        // toISOString) so this always matches the local calendar
        // day, regardless of timezone.
        const dateStr = `${localDate.getFullYear()}-${String(localDate.getMonth() + 1).padStart(2, "0")}-${String(localDate.getDate()).padStart(2, "0")}`;

        const isFuture = dateStr > today;
        const isToday = dateStr === today;

        let bg = "";

        if (!isFuture) {
            const pct = dayPct(dateStr);

            if (pct === 100) {
                bg = "background:var(--primary);color:#0f2019;";
            } else if (pct >= 50) {
                bg = "background:var(--teal);color:#0f2019;";
            } else if (pct > 0) {
                bg = "background:var(--amber);color:#0f2019;";
            }
        }

        cells.push(`
            <div
                class="habits-cal-cell ${isToday ? "today" : ""} ${isFuture ? "future" : ""}"
                style="${bg}"
                ${isFuture ? "" : `data-jump-to-date="${dateStr}"`}
                title="${isFuture ? "Upcoming" : fmtNice(dateStr) + " — " + dayPct(dateStr) + "%"}">
                ${d}
            </div>
        `);
    }

    grid.innerHTML = cells.join("");
}

/* ==========================================
   Habits management panel
========================================== */

function renderManage() {
    const list = document.getElementById("habitsManageList");

    if (!list) {
        return;
    }

    if (!habits.length) {
        list.innerHTML = `
            <div class="habits-empty-note">
                No habits yet — add your first one below.
            </div>
        `;
        return;
    }

    list.innerHTML = habits.map(h => `
        <div class="habits-manage-item">
            <span>${habitIcon(h, { edit: true })} ${escapeHtml(habitLabel(h))}</span>
            <button
                type="button"
                class="habits-del-btn"
                data-del-habit="${h.id}"
                title="Remove">
                ${icon("close")}
            </button>
        </div>
    `).join("");
}

/* ==========================================
   View switching + master render
========================================== */

function setView(view) {
    currentView = view;

    document.querySelectorAll("[data-habits-view]").forEach(btn => {
        btn.classList.toggle("active", btn.dataset.habitsView === view);
    });

    document.querySelectorAll("[data-habits-panel]").forEach(panel => {
        panel.classList.toggle("active", panel.dataset.habitsPanel === view);
    });

    renderAll();
}

function renderAll() {
    renderHero();

    if (currentView === "today") renderToday();
    if (currentView === "calendar") renderCalendar();
    if (currentView === "habits") renderManage();
}

/* ==========================================
   Event wiring
========================================== */

document.addEventListener("click", e => {
    const target = e.target;

    const viewBtn = target.closest("[data-habits-view]");

    if (viewBtn) {
        setView(viewBtn.dataset.habitsView);
        return;
    }

    if (target.closest("#habitsPrevDay")) {
        selectedDate = addDays(selectedDate, -7);
        openDay = null;
        renderToday();
        return;
    }

    if (target.closest("#habitsNextDay")) {
        selectedDate = addDays(selectedDate, 7);
        openDay = null;
        renderToday();
        return;
    }

    if (target.closest("#habitsTodayBtn")) {
        selectedDate = todayStr();
        openDay = null;
        renderToday();
        return;
    }

    if (target.matches("#habitsCalPrev")) {
        calendarMonth.setMonth(calendarMonth.getMonth() - 1);
        renderCalendar();
        return;
    }

    if (target.matches("#habitsCalNext")) {
        calendarMonth.setMonth(calendarMonth.getMonth() + 1);
        renderCalendar();
        return;
    }

    if (target.matches("#habitsCalToday")) {
        calendarMonth = new Date();
        calendarMonth.setDate(1);
        renderCalendar();
        return;
    }

    const dayBtn = target.closest("[data-open-day]");

    if (dayBtn) {
        const key = dayBtn.dataset.openDay;
        openDay = openDay === key ? "" : key;
        renderToday();
        document.querySelector(`[data-open-day="${key}"]`)?.focus({ preventScroll: true });
        return;
    }

    const habitRow = target.closest("[data-toggle-habit]");

    if (habitRow) {
        const habitId = habitRow.dataset.toggleHabit;
        // The dot's own day (a past day of this week too).
        const date = habitRow.dataset.date || selectedDate;
        const refresh = () => { loadData(); renderToday(); renderHero(); };
        // The Water goal opens the water sheet for that day (it ticks itself at the goal).
        const waterHabit = habits.find(h => h.id === habitId);
        if (waterHabit && (waterHabit.icon === "hb:water" || /water/i.test(String(waterHabit.name || "")))) {
            const [yy, mm, dd] = date.split("-").map(Number);
            import("./waterSheet.js").then(m => m.openWaterSheet({
                date: new Date(yy, mm - 1, dd, 12), habit: waterHabit,
                onChange: refresh
            })).then(refresh);
            return;
        }
        // Prayer and Bible open their own sheet, for today only (their lists and plans are kept by day).
        if (date === todayStr()) {
            const kind = faithKind(habits, habitId);
            if (kind) {
                import("./faithSheets.js").then(m => (kind === "prayer" ? m.openPrayerSheet : m.openBibleSheet)({
                    habit: habits.find(h => h.id === habitId), onChange: refresh
                })).then(refresh);
                return;
            }
        }
        toggleCheck(date, habitId);

        // Only a tick animates: the check, a small pop on that dot, the bar and the rings.
        const on = isChecked(date, habitId);
        renderToday(on ? { id: habitId, date } : null);
        renderHero();
        // The tick is the reward (a tiny buzz); only finishing today's last habit opens the full-screen moment.
        if (on) {
            const allDone = date === todayStr() && habits.length > 0 && habits.every(h => isChecked(date, h.id));
            celebrateHabit(habits.find(h => h.id === habitId), { allDone, count: habits.length, done: habits.filter(h => isChecked(date, h.id)).length, streak: allDone ? habitStreak(entries, habits, date) : 0, days: allDone ? weekDots(date, k => dayCompleteOn(entries, k, habits)) : null });
        }
        document.querySelector(`[data-toggle-habit="${CSS.escape(habitId)}"][data-date="${date}"]`)?.focus({ preventScroll: true });
        return;
    }

    const calCell = target.closest("[data-jump-to-date]");

    if (calCell) {
        selectedDate = calCell.dataset.jumpToDate;
        setView("today");
        return;
    }

    const iconBtn = target.closest("[data-change-icon]");

    if (iconBtn) {
        changeIcon(iconBtn.dataset.changeIcon);
        return;
    }

    const delBtn = target.closest("[data-del-habit]");

    if (delBtn) {
        habits = habits.filter(h => h.id !== delBtn.dataset.delHabit);
        saveHabits();
        renderManage();
        renderHero();
        return;
    }

    if (target.matches("#addHabitBtn")) {
        addNewHabit();
        return;
    }
});

document.addEventListener("keydown", e => {
    if (e.key === "Enter" && e.target.id === "newHabitInput") {
        addNewHabit();
    }

    // A habit row is a checkbox: Space or Enter ticks it.
    if ((e.key === " " || e.key === "Enter") && e.target.matches?.("[data-toggle-habit]:not(button)")) {
        e.preventDefault();
        e.target.click();
    }
});

async function addNewHabit() {
    const input = document.getElementById("newHabitInput");
    const name = input?.value.trim();

    if (!name) {
        return;
    }

    // The chip they tapped, else the best fit, else the picker asks.
    // Closing the picker without choosing leaves the name in the field.
    const iconId = await iconForNewHabit(name, input._iconSuggest);

    if (!iconId) {
        input?.focus();
        return;
    }

    habits.push({
        id: "h" + Date.now(),
        name,
        icon: storedIcon(iconId)
    });

    saveHabits();

    if (input) {
        input.value = "";
        input._iconSuggest?.reset();
    }

    renderManage();
    renderHero();
}

async function changeIcon(habitId) {
    const habit = habits.find(h => h.id === habitId);

    if (!habit) {
        return;
    }

    const iconId = await pickHabitIcon({
        name: habitLabel(habit),
        current: habitIconId(habit),
        title: "Change the icon"
    });

    if (!iconId) {
        return;
    }

    habit.icon = storedIcon(iconId);
    delete habit.color;
    saveHabits();
    renderAll();
    document.querySelector(`[data-change-icon="${CSS.escape(habitId)}"]`)?.focus();
}

/* ==========================================
   Init
========================================== */

loadData();
renderAll();

// The bar eases on a tick, not when the page first draws it.
requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById("habitsProgress")?.classList.add("is-live")));

{
    const input = document.getElementById("newHabitInput");
    if (input) attachIconSuggestions(input, { anchor: input.closest(".habits-add-row") });
}

import("./cloudSync.js").then(({ initCloudSync }) => {
    initCloudSync().then(() => {
        loadData();
        renderAll();
    });
}).catch(() => {});

// The profile can arrive after the first draw (a player just approved): the
// starting list depends on it.
window.addEventListener("sb:access", () => { loadData(); renderAll(); });
