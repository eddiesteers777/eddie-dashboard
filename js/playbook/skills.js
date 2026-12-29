// Skill tests (2026-12-20): pick a skill, type each player's number, keep their best. Rules: skillModel.js.
import "./shell.js";
import * as K from "./skillModel.js";
import * as T from "./teamModel.js";
import { loadAll, saveSkills, h, toast } from "./pfData.js";

const $ = id => document.getElementById(id);
let data = loadAll();
const params = new URLSearchParams(location.search);
let skill = K.skillOf(data.skills, params.get("skill")) ? params.get("skill") : data.skills.skills[0]?.id || "";
$("skDate").value = T.todayKey();

// Who is tested: on a day attendance was taken, the players marked here or late; otherwise everyone
// not marked Out on the roster.
function players() {
    const date = $("skDate").value;
    const marked = data.team.sessions.filter(s => s.date === date && !s.cancelled && Object.keys(s.marks || {}).length);
    const out = new Set(data.roster.filter(p => p.status === "out").map(p => p.id));
    if (marked.length) {
        const here = new Set(marked.flatMap(s => Object.entries(s.marks).filter(([, m]) => m === "here" || m === "late").map(([r]) => r)));
        return { list: data.roster.filter(p => here.has(p.id) && !out.has(p.id)), from: "attendance", left: data.roster.length - here.size };
    }
    return { list: data.roster.filter(p => !out.has(p.id)), from: "roster", left: out.size };
}

function drawChips() {
    const box = $("skChips"); box.replaceChildren();
    for (const s of data.skills.skills) {
        const b = h("button", "pb-chip", s.name); b.type = "button"; b.setAttribute("aria-pressed", String(s.id === skill));
        b.onclick = () => { skill = s.id; draw(); };
        box.append(b);
    }
}

function draw() {
    drawChips(); drawManage();
    const s = K.skillOf(data.skills, skill);
    $("skTitle").textContent = s ? s.name : "Skills";
    $("skHint").textContent = s ? s.hint : "Add a skill to test below.";
    const date = $("skDate").value;
    const who = players();
    $("skWho").textContent = !s ? "" : who.from === "attendance" ? `${who.list.length} here, from attendance${who.left ? `. ${who.left} left off` : ""}.` : `${who.list.length} players${who.left ? `, ${who.left} out left off` : ""}.`;
    const list = $("skList"); list.replaceChildren();
    $("skEmpty").hidden = data.roster.length > 0;
    list.hidden = !s || !who.list.length;
    if (!s) return;
    for (const p of who.list) {
        const row = h("div", "pf-row pf-entry");
        const best = K.bestOf(data.skills, skill, p.id, date), today = K.entryOn(data.skills, skill, p.id, date);
        const lab = h("label", "pf-row-t"); lab.htmlFor = "sk-" + p.id;
        lab.append(h("b", "", p.name), h("small", "", best ? `Best ${best.v}` : "First test"));
        const badge = h("span", "pf-badge", "New best");
        badge.hidden = !(today && best && today.v > best.v);
        const input = h("input", "pf-numin"); input.id = "sk-" + p.id; input.inputMode = "numeric"; input.autocomplete = "off"; input.maxLength = 4;
        input.value = today ? String(today.v) : "";
        input.setAttribute("aria-label", `${p.name}, ${s.name}`);
        input.oninput = () => {
            input.value = input.value.replace(/\D/g, "").slice(0, 4);
            const v = input.value;
            badge.hidden = !(v !== "" && best && Number(v) > best.v);
            data.skills = K.setEntry(data.skills, skill, p.id, date, v === "" ? "" : Number(v));
            if (!saveSkills(data.skills)) toast("Couldn't save on this device");
            countDone();
        };
        input.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); const all = [...list.querySelectorAll("input")]; all[all.indexOf(input) + 1]?.focus(); } };
        input.enterKeyHint = "next";
        row.append(lab, badge, input);
        list.append(row);
    }
    countDone();
}
function countDone() {
    const date = $("skDate").value, who = players().list;
    const done = who.filter(p => K.entryOn(data.skills, skill, p.id, date)).length;
    document.title = `${K.skillOf(data.skills, skill)?.name || "Skills"} · ${done} of ${who.length} | Southbound Playbook`;
    $("skDone").textContent = who.length && skill ? `Saved as you type · ${done} of ${who.length} done` : "";
}

function drawManage() {
    const box = $("skManageList"); box.replaceChildren();
    for (const s of data.skills.skills) {
        const row = h("div", "pf-manage-row");
        row.append(h("span", "", s.name));
        const del = h("button", "pb-btn", "Remove"); del.type = "button";
        del.onclick = async () => {
            const n = data.skills.entries.filter(e => e.s === s.id).length;
            const { sbConfirm } = await import("../ui.js");
            if (!(await sbConfirm(n ? `Its ${n} saved number${n === 1 ? "" : "s"} go too.` : "Nothing has been saved for it yet.", { title: `Remove ${s.name}?`, confirmLabel: "Remove", danger: n > 0 }))) return;
            data.skills = K.removeSkill(data.skills, s.id);
            if (skill === s.id) skill = data.skills.skills[0]?.id || "";
            saveSkills(data.skills); draw(); toast("Skill removed");
        };
        row.append(del); box.append(row);
    }
}
$("skAddForm").onsubmit = e => {
    e.preventDefault();
    const f = e.target.elements;
    const r = K.addSkill(data.skills, f.name.value, f.hint.value);
    if (!r.id) return toast(data.skills.skills.length >= K.MAX_SKILLS ? `Up to ${K.MAX_SKILLS} skills` : "That skill is already on the list");
    data.skills = r.st; skill = r.id;
    if (!saveSkills(data.skills)) return toast("Couldn't save on this device");
    e.target.reset(); draw(); toast("Skill added");
};
$("skDate").onchange = () => draw();
draw();
