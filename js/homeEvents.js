/* Southbound: fills the Upcoming events banner on the home page (js/upcomingEvents.js has the rules and the words).
   One small request to the database, without loading the whole Firebase kit. */
import { GROUP_EVENT, bannerState, sessionsQuery, nextSession } from "./upcomingEvents.js";

const ASK = "https://firestore.googleapis.com/v1/projects/eddie-s-dashboard/databases/(default)/documents:runQuery";
const row = document.querySelector("#sbeBanner .sbe-group");

function draw(event, today) {
    const s = bannerState(event, today);
    row.querySelector(".sbe-tile i").textContent = s.top;
    row.querySelector(".sbe-tile b").textContent = s.big;
    row.querySelector(".sbe-txt b").textContent = s.title;
    row.querySelector(".sbe-txt span").textContent = s.line;
    const btn = row.querySelector(".sbe-btn");
    btn.textContent = s.button;
    btn.href = s.dated ? `start.html?sport=soccer&service=soccer_group&session=${s.date}` : "contact.html?about=soccer_group";
    row.classList.toggle("is-dated", s.dated);
}

if (row) {
    const now = new Date(), pad = n => String(n).padStart(2, "0");
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    if (GROUP_EVENT.date) draw(GROUP_EVENT, today);
    fetch(ASK, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sessionsQuery(today)) })
        .then(r => (r.ok ? r.json() : null))
        .then(rows => { const next = nextSession(rows, today); if (next) draw(next, today); })
        .catch(() => { /* offline or not set up yet: "Date coming soon" stays */ });
}
