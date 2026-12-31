/* Southbound: fills the Upcoming events banner on the home page (js/upcomingEvents.js has the rules and the words).
   One small request to the database, without loading the whole Firebase kit. */
import { GROUP_EVENT, bannerState, sessionsQuery, nextSession } from "./upcomingEvents.js";

const ASK = "https://firestore.googleapis.com/v1/projects/eddie-s-dashboard/databases/(default)/documents:runQuery";
const row = document.querySelector("#sbeBanner .sbe-group");

function draw(event, today) {
    const s = bannerState(event, today);
    const el = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
    row.querySelector(".sbe-lab").textContent = s.label;
    row.querySelector(".sbe-tiles").replaceChildren(...[...s.tiles].map((c, i) => {
        const tile = el(c === " " ? "u" : "i", c);
        tile.style.setProperty("--n", i);
        return tile;
    }));
    /* the tiles are hidden from screen readers, so the line under them carries the date for them */
    const line = row.querySelector(".sbe-line");
    line.textContent = s.line;
    if (s.dated) line.prepend(Object.assign(el("span", `${s.spoken}, `), { className: "sbe-sr" }));
    row.querySelector(".sbe-lamps").replaceChildren(...s.lights.map(open => Object.assign(el("s", ""), { className: open ? "is-open" : "" })));
    row.querySelector(".sbe-spots b").textContent = s.spots;
    row.querySelector(".sbe-spots").hidden = !s.spots;
    const btn = row.querySelector(".sbe-btn");
    btn.textContent = s.button;
    btn.href = s.dated ? `start.html?sport=soccer&service=soccer_group&session=${s.date}` : "contact.html?about=soccer_group";
    row.classList.toggle("is-dated", s.dated);
    row.hidden = !s.dated;
    row.parentElement.classList.toggle("has-group", s.dated);
}

if (row) {
    const now = new Date(), pad = n => String(n).padStart(2, "0");
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    if (GROUP_EVENT.date) draw(GROUP_EVENT, today);
    fetch(ASK, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sessionsQuery(today)) })
        .then(r => (r.ok ? r.json() : null))
        .then(rows => { const next = nextSession(rows, today); if (next) draw(next, today); })
        .catch(() => { /* offline or not set up yet: the group row stays hidden */ });
}
