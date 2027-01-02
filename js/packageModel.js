/* ==========================================
   Southbound — Packages page: which package fits (pure)

   Up to three questions: who is training, what, and how they like to train.
   Returns the package key that matches the cards on packages.html
   (data-pkg="solo | group | camp | online"). No prices live here: the cards own them.
========================================== */

export const QUESTIONS = [
    { id: "who", title: "Who is training?", options: [{ v: "child", label: "My child" }, { v: "me", label: "Me" }] },
    { id: "what", title: "What do you want to work on?", options: [{ v: "soccer", label: "Soccer" }, { v: "run", label: "Running or strength" }] },
    { id: "how", title: "How do you like to train?", options: [{ v: "solo", label: "One player and a coach" }, { v: "group", label: "With a few others" }, { v: "camp", label: "Three days this summer" }] },
];

/* The next question to ask, or null when an answer is known. Running and strength is always online coaching. */
export function nextQuestion(answers) {
    if (answers.what === "run") return null;
    return QUESTIONS.find((q) => !answers[q.id]) || null;
}

export function pick(answers) {
    if (answers.what === "run") return "online";
    if (!answers.how) return null;
    return answers.how;
}

/* The line under the match. Says why, and never gives a price. */
export const WHY = {
    solo: "One player, one coach, one focus per session.",
    group: "A few players together: lots of touches and real competition.",
    camp: "Three days for middle school players.",
    online: "Running, strength or both, with a weekly check-in and written feedback.",
};
