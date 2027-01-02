/* Packages page: three taps to the right package (js/packageModel.js). The match is highlighted and scrolled to; the cards keep their own words and prices. */
import { QUESTIONS, nextQuestion, pick, WHY } from "./packageModel.js";

const root = document.getElementById("pkPick"), body = document.getElementById("pkPickBody");
if (root && body) {
    root.hidden = false;
    let answers = {};
    const cards = () => [...document.querySelectorAll("[data-pkg]")];
    const clear = () => cards().forEach((c) => c.classList.remove("is-match"));
    const btn = (label, cls, fn) => { const b = document.createElement("button"); b.type = "button"; b.className = cls; b.textContent = label; b.addEventListener("click", fn); return b; };
    function draw() {
        body.innerHTML = "";
        const q = nextQuestion(answers), key = q ? null : pick(answers);
        if (q) {
            const n = QUESTIONS.findIndex((x) => x.id === q.id) + 1;
            const h = document.createElement("p"); h.className = "pk-q"; h.textContent = `${n} of 3. ${q.title}`;
            const row = document.createElement("div"); row.className = "pk-row";
            q.options.forEach((o) => row.append(btn(o.label, "pk-chip", () => { answers[q.id] = o.v; draw(); })));
            body.append(h, row);
            return;
        }
        const card = document.querySelector(`[data-pkg="${key}"]`);
        clear();
        if (!card) return;
        card.classList.add("is-match");
        const name = card.querySelector("h3")?.textContent || "";
        const p = document.createElement("p"); p.className = "pk-q"; p.innerHTML = "Your match: <b></b>. " + WHY[key];
        p.querySelector("b").textContent = name;
        const row = document.createElement("div"); row.className = "pk-row";
        row.append(btn("Show me", "pk-chip pk-go", () => { card.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" }); card.querySelector("a")?.focus({ preventScroll: true }); }),
            btn("Start over", "pk-chip", () => { answers = {}; clear(); draw(); }));
        body.append(p, row);
    }
    draw();
}
