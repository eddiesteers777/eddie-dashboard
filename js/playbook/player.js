// One player's profile (2026-12-20): everything from attendance, games, fitness and skill tests. Rules: profileModel.js.
import "./shell.js";
import * as P from "./profileModel.js";
import * as R from "./rosterModel.js";
import { isSample } from "./sampleModel.js";
import { loadAll, saveRoster, h, toast } from "./pfData.js";

const $ = id => document.getElementById(id);
const id = new URLSearchParams(location.search).get("id") || "";
let data = loadAll();

function row(title, sub, value, valueCls, extra) {
    const r = h("div", "pf-row");
    const t = h("div", "pf-row-t"); t.append(h("b", "", title)); if (sub) t.append(h("small", "", sub));
    const v = h("div", "pf-row-v"); v.append(h("span", valueCls || "", value)); if (extra) v.append(h("small", "pf-good", extra));
    r.append(t, v); return r;
}

function draw() {
    const m = P.profile(data, id);
    $("pfBody").hidden = !m; $("pfMissing").hidden = !!m;
    if (!m) { $("pfName").textContent = "Player"; return; }
    const p = m.player;
    document.title = `${p.name} | Southbound Playbook`;
    $("pfName").textContent = p.name;
    $("pfMeta").textContent = [p.num == null ? "" : "#" + p.num, R.POSITION_LABELS[p.pos]].filter(Boolean).join(" · ");
    $("pfStatus").value = m.status; $("pfBack").value = m.back; $("pfBackL").hidden = !m.status;

    const tiles = $("pfTiles"); tiles.replaceChildren();
    for (const [n, l] of [[m.totals.g, "Goals"], [m.totals.a, "Assists"], [m.totals.perGame ?? "–", "Min a game"], [m.att.absent, "Missed"]]) {
        const t = h("div", "pf-tile"); t.append(h("b", "", String(n)), h("span", "", l)); tiles.append(t);
    }
    const parts = [];
    if (m.totals.games) parts.push(`${m.totals.games} game${m.totals.games === 1 ? "" : "s"}${m.totals.mins ? `, ${m.totals.mins} minutes` : ""}.`);
    if (m.att.held) parts.push(`${m.att.absent} practice${m.att.absent === 1 ? "" : "s"} missed of ${m.att.held}${m.att.excused ? `, ${m.att.excused} excused` : ""}.`);
    if (m.owed) parts.push(`${m.owed} make-up run${m.owed === 1 ? "" : "s"} owed.`);
    $("pfTileNote").textContent = parts.join(" ") || "Numbers show up here once attendance, games or tests are saved.";

    const fit = $("pfFit"); fit.replaceChildren();
    const f = m.fit;
    if (f.mile) {
        const sub = [f.mile.tests > 1 ? `Day 1 was ${P.mileText(f.mile.first)}` : `Tested ${P.shortDate(f.mile.firstDate)}`, f.goals.mile && f.met.mile ? `goal ${P.mileText(f.goals.mile)} met` : "", f.mile.nonstop ? "" : "walked"].filter(Boolean).join(" · ");
        fit.append(row("Mile", sub, P.mileText(f.mile.best), "pf-num", P.mileChange(f.mile)));
    }
    if (f.beep) {
        const sub = [f.beep.tests > 1 ? `Day 1 was ${P.beepText(f.beep.first)}` : `Tested ${P.shortDate(f.beep.firstDate)}`, f.goals.beep && f.met.beep ? `goal ${P.beepText(f.goals.beep.level * 100 + f.goals.beep.shuttle)} met` : ""].filter(Boolean).join(" · ");
        fit.append(row("Beep test", sub, P.beepText(f.beep.best), "pf-num", P.beepChange(f.beep)));
    }
    if (f.agility) {
        const sub = f.agility.tests > 1 ? `Day 1 was ${P.agilityText(f.agility.first)}` : `Tested ${P.shortDate(f.agility.firstDate)}`;
        fit.append(row("5-10-5", sub, P.agilityText(f.agility.best), "pf-num", P.agilityChange(f.agility)));
    }
    if (!f.mile && !f.beep && !f.agility) fit.append(h("p", "pb-hint", "No fitness tests yet. They come from the Fitness page."));

    const sk = $("pfSkills"); sk.replaceChildren();
    const tested = m.skills.filter(s => s.best !== null);
    for (const s of tested) sk.append(row(s.name, s.prev !== null ? `Best on ${P.shortDate(s.date)} · was ${s.prev}` : `Tested ${P.shortDate(s.date)}`, String(s.best), "pf-num"));
    const next = P.nextGoal(m);
    if (next) sk.append(h("p", "pf-next", `Next mark: ${next.next} on ${next.name.toLowerCase()}. ${next.left} to go.`));
    if (!tested.length) sk.append(h("p", "pb-hint", "No skill tests yet."));

    const gb = $("pfGamesBox"); gb.replaceChildren();
    if (!m.games.length) gb.append(h("p", "pb-hint", "No saved games with this player yet."));
    else {
        const t = h("table", "pf-gtable"), head = h("tr");
        for (const c of ["Game", "Min", "G", "A"]) { const th = h("th", "", c); th.scope = "col"; head.append(th); }
        const thead = h("thead"); thead.append(head); t.append(thead);
        const body = h("tbody");
        for (const g of m.games.slice(0, 8)) {
            const tr = h("tr"), th = h("th"); th.scope = "row";
            th.append(h("span", "", `${P.shortDate(g.date)}${g.opp ? " · " + g.opp : ""} `), h("span", "pf-res pf-res-" + g.res, `${g.res} ${g.us}–${g.them}`));
            tr.append(th, h("td", "", g.mins ? String(g.mins) : "–"), h("td", "", String(g.g)), h("td", "", String(g.a)));
            body.append(tr);
        }
        t.append(body); gb.append(t);
        if (m.games.length > 8) gb.append(h("p", "pb-hint", `${m.games.length - 8} older games on the Players page under Games.`));
    }

    const dots = $("pfDots"); dots.replaceChildren();
    dots.setAttribute("role", "img");
    const counts = { here: 0, late: 0, absent: 0, excused: 0, "": 0 };
    for (const s of m.att.recent) { counts[s.mark] = (counts[s.mark] || 0) + 1; const d = h("span", "pf-dot pf-dot-" + (s.mark || "none")); d.title = `${P.shortDate(s.date)}: ${s.mark || "not marked"}`; dots.append(d); }
    dots.setAttribute("aria-label", m.att.recent.length ? `Last ${m.att.recent.length} sessions: ${counts.here} here, ${counts.late} late, ${counts.absent} absent, ${counts.excused} excused` : "No attendance yet");
    if (!m.att.recent.length) dots.append(h("p", "pb-hint", "No attendance taken yet."));
    $("pfDotKey").hidden = !m.att.recent.length;

    const note = isSample(p) ? "" : p.note;
    $("pfNoteBox").hidden = !note; $("pfNote").textContent = note;
}

function saveStatus() {
    const st = $("pfStatus").value;
    const next = R.setStatus(data.roster, id, st, st ? $("pfBack").value : "");
    if (!saveRoster(next)) return toast("Couldn't save on this device");
    data = loadAll(); draw(); toast(st ? `Marked ${P.STATUS_LABELS[st].toLowerCase()}` : "Marked available");
}
$("pfStatus").onchange = saveStatus;
$("pfBack").onchange = saveStatus;
draw();
