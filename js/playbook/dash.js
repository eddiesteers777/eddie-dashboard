// The coach's dashboard on the Week page (2026-12-20), under the Today card: the season so far, up to three
// things worth a look, team leaders, fitness since Day 1 and this week's new bests. Rules: profileModel.js.
// Nothing here is typed in: it all comes from attendance, the game clock, fitness tests and skill tests.
import "./shell.js";
import * as P from "./profileModel.js";
import { loadAll, h, profileHref } from "./pfData.js";
import { timeText } from "./weekModel.js";
import { icon } from "../icons.js";

const box = document.getElementById("pfDash");
const link = (href, cls, text) => { const a = h("a", cls, text); a.href = href; return a; };
const sec = (title, extra) => { const s = h("section", "pd-sec"); const head = h("div", "pd-head"); head.append(h("h2", "pd-h", title)); if (extra) head.append(extra); s.append(head); return s; };
let board = "goals";
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const dayWord = n => (n.days === 0 ? "Today" : n.days === 1 ? "Tmrw" : n.days < 7 ? DOW[new Date(n.date + "T12:00").getDay()] : P.shortDate(n.date));

function draw() {
    const data = loadAll();
    if (!box) return;
    if (!data.roster.length) { box.hidden = true; return; }
    box.hidden = false;
    const out = [];

    const s = P.season(data);
    if (s.games || s.next) {
        const strip = h("section", "pd-strip");
        const cell = (k, v, sub, cls) => { const c = h("div", "pd-cell"); c.append(h("span", "pd-k", k), h("b", cls || "", v), h("small", "", sub)); return c; };
        strip.append(
            cell("Record", s.games ? `${s.w}–${s.l}–${s.t}` : "–", s.games ? "won, lost, tied" : "no games saved"),
            cell("Goals", s.games ? `${s.gf}–${s.ga}` : "–", "for, against"),
            s.next ? cell("Next game", dayWord(s.next), [s.next.opp ? (s.next.away ? "at " : "vs ") + s.next.opp : "", timeText(s.next.time)].filter(Boolean).join(", ") || P.shortDate(s.next.date), "pd-gold") : cell("Next game", "–", "none on the schedule")
        );
        out.push(strip);
    }

    const w = P.worthALook(data);
    if (w.length) {
        const s2 = sec("Worth a look", h("small", "pd-note", `${w.length} thing${w.length === 1 ? "" : "s"}`));
        const list = h("div", "pd-list");
        for (const it of w) {
            const href = it.rid ? profileHref(it.rid) : it.kind === "goals" ? "playbook-players.html#games" : it.kind === "test" ? "playbook-fitness.html" : "playbook-players.html";
            const a = link(href, "pd-item pd-" + it.kind, null);
            const t = h("span", "pd-item-t"); t.append(h("b", "", it.text), h("small", "", it.sub));
            const ic = h("span", "pd-ic"); ic.setAttribute("aria-hidden", "true");
            ic.innerHTML = icon({ attend: "alertTriangle", goals: "flag", minutes: "clock", test: "activity" }[it.kind] || "activity");
            a.append(ic, t);
            list.append(a);
        }
        s2.append(list); out.push(s2);
    }

    const boards = P.boards(data).filter(b => P.leaders(data, b.id).length);
    if (boards.length) {
        if (!boards.some(b => b.id === board)) board = boards[0].id;
        const s3 = sec("Team leaders");
        const chips = h("div", "pb-chips pd-chips"); chips.setAttribute("role", "group"); chips.setAttribute("aria-label", "Leaders for");
        for (const b of boards) { const c = h("button", "pb-chip", b.label); c.type = "button"; c.setAttribute("aria-pressed", String(b.id === board)); c.onclick = () => { board = b.id; draw(); }; chips.append(c); }
        const list = h("ol", "pd-leaders");
        P.leaders(data, board).forEach((r, i) => { const li = h("li"); const a = link(profileHref(r.rid), "pd-lead", null); a.append(h("span", "pd-rank", String(i + 1)), h("b", "", r.name), h("span", "pd-val", board === "minutes" ? r.text + " a game" : r.text)); li.append(a); list.append(li); });
        const foot = { goals: "From the game clock.", assists: "From the game clock.", minutes: "Minutes a game, counted by the game clock.", mile: "Best nonstop mile.", beep: "Best beep test level." }[board] || "Best number on the skill test.";
        s3.append(chips, list, h("p", "pb-hint pd-foot", foot)); out.push(s3);
    }

    const f = P.fitnessSince(data);
    if (f) {
        const s4 = sec("Fitness since Day 1"), card = h("div", "pd-card");
        for (const [k, label] of [["mile", "Mile, team middle time"], ["beep", "Beep test, team middle"], ["agility", "5-10-5, team middle time"]]) {
            const x = f[k]; if (!x) continue;
            const row = h("div", "pd-fit");
            const top = h("div", "pd-fit-top"); top.append(h("b", "", label), h("span", "pd-val", `${x.firstText} → ${x.bestText}`));
            row.append(top);
            if (x.goal && x.tested) {
                const bar = h("div", "pd-bar"), fill = h("span"); fill.style.width = Math.round(x.met / x.tested * 100) + "%"; bar.append(fill);
                bar.setAttribute("role", "img"); bar.setAttribute("aria-label", `${x.met} of ${x.tested} met the goal`);
                row.append(bar, h("small", "", `${x.met} of ${x.tested} met your ${k === "mile" ? P.mileText(x.goal) : "level " + P.beepText(x.goal.level * 100 + x.goal.shuttle)} goal`));
            }
            card.append(row);
        }
        s4.append(card); out.push(s4);
    }

    const nb = P.recentBests(data);
    if (nb.length) {
        const s5 = sec("New bests, last 7 days"), chips = h("div", "pd-bests");
        for (const b of nb.slice(0, 4)) { const a = link(profileHref(b.rid), "pd-best", null); a.append(h("b", "", `${b.name} · ${b.what} ${b.now}`), h("span", "", ` (was ${b.was})`)); chips.append(a); }
        s5.append(chips); out.push(s5);
    }

    out.push(link("playbook-players.html", "pb-btn pb-primary pd-all", `See all ${data.roster.length} players`));
    box.replaceChildren(...out);
}
try { draw(); } catch (e) { console.warn("Southbound: Playbook dashboard.", e); }
