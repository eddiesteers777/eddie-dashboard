/* ==========================================
   Southbound Nutrition
========================================== */

const RACE_DAY = new Date("2026-11-07T00:00:00");

let currentDate = new Date();

const macros = {

    calories:{

        title:"Calories",

        unit:"kcal",

        goal:3200,

        step:100,

        color:"#C9AD84"

    },

    protein:{

        title:"Protein",

        unit:"g",

        goal:180,

        step:10,

        color:"var(--green)"

    },

    carbs:{

        title:"Carbohydrates",

        unit:"g",

        goal:450,

        step:25,

        color:"var(--yellow)"

    },

    fat:{

        title:"Fat",

        unit:"g",

        goal:70,

        step:5,

        color:"var(--orange)"

    },

    water:{

        title:"Water",

        unit:"oz",

        goal:100,

        step:8,

        color:"var(--cyan)"

    },

    sodium:{

        title:"Sodium",

        unit:"mg",

        goal:3000,

        step:250,

        color:"var(--purple)"

    }

};

let nutrition = {};

function getKey(date){

    // The local calendar day (the UTC date moved evening entries onto tomorrow).
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

}

function createBlankDay(){

    const day = {

        breakfast:"",

        lunch:"",

        dinner:"",

        snacks:"",

        workoutTitle:"Rest Day",

        workoutDescription:"No workout scheduled.",

        foodLog:{
            breakfast:[],
            lunch:[],
            dinner:[],
            snacks:[]
        }

    };

    Object.keys(macros).forEach(m=>{

        day[m]=0;

    });

    return day;

}
/* ==========================================
   Build Macro Cards
========================================== */

function renderMacroCards(){

    const grid = document.getElementById("macroGrid");

    grid.innerHTML = "";

    Object.entries(macros).forEach(([key,macro])=>{

        const card = document.createElement("div");

        card.className = "macro-card";
        card.style.setProperty("--macro-color", macro.color);

        card.innerHTML = `

            <div class="card-top">

                <div class="card-title">

                    ${macro.title}

                </div>

                <div
                    class="goal-label"
                    id="${key}Goal">

                    Goal: ${macro.goal} ${macro.unit}

                </div>

            </div>

            <div class="big-value">

                <span id="${key}Value">

                    0

                </span>

                <small>

                    ${macro.unit}

                </small>

            </div>

            <div class="progress">

                <div
                    class="progress-fill"
                    id="${key}Progress">

                </div>

            </div>

            <div class="controls">

                <button

                    class="adjust-btn"

                    data-action="minus"

                    data-macro="${key}">

                    −

                </button>

                <div class="metric-display">

                    <span

                        class="current"

                        id="${key}Display">

                        0

                    </span>

                    <span class="label">

                        Today

                    </span>

                </div>

                <button

                    class="adjust-btn"

                    data-action="plus"

                    data-macro="${key}">

                    +

                </button>

            </div>

            <div

                class="remaining"

                id="${key}Remaining">

                ${macro.goal} ${macro.unit} remaining

            </div>

            <button

                class="goal-btn"

                data-goal="${key}">

                Edit Goal

            </button>

        `;

        grid.appendChild(card);

    });

}
/* ==========================================
   Goals (js/nutritionGoals.js): saved per person as
   "nutrition-goals"; a client starts from their own starting point
   (scaled to their Fueling body weight), never the coach's numbers.
========================================== */

let savedGoals = null;
let goalsModule = null;

async function applyGoals(){

    try {
        goalsModule = goalsModule || await import("./nutritionGoals.js");
        const read = key => { try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; } };
        savedGoals = read("nutrition-goals");
        // The built-in coach goals are Eddie's own, so only his account gets them (js/role.js).
        const isCoach = (await import("./role.js")).showsPersonalPlan();
        let bodyWeightLb = null;
        const plans = read("fueling-plans");
        const fuelingProfile = read("fueling-profile");
        if (!isCoach && ((Array.isArray(plans) && plans.length) || fuelingProfile?.fields?.bodyWeight)) {
            const { profileFromPlans } = await import("./workoutFuel.js");
            bodyWeightLb = Number(profileFromPlans(Array.isArray(plans) ? plans : [], fuelingProfile).bodyWeight) || null;
        }
        const { goals, custom } = goalsModule.resolveGoals(savedGoals, { isCoach, bodyWeightLb });
        Object.entries(goals).forEach(([key, value]) => { if (macros[key]) macros[key].goal = value; });
        showGoalsNote(!isCoach && !custom, Boolean(bodyWeightLb));
    } catch (error) {
        console.warn("Nutrition goals could not be loaded:", error);
    }

}

function showGoalsNote(show, fromWeight){

    let note = document.getElementById("goalsNote");
    if (!show) { note?.remove(); return; }
    if (!note) {
        note = document.createElement("p");
        note.id = "goalsNote";
        note.className = "nutrition-goals-note";
        document.getElementById("macroGrid")?.insertAdjacentElement("beforebegin", note);
    }
    note.textContent = fromWeight
        ? "Starting goals, based on the body weight in your Fueling plan. Tap Edit Goal on any card to make them yours."
        : "Starting goals for an active adult. Tap Edit Goal on any card to make them yours, or add your weight in Fueling for goals that fit you.";

}

function saveGoal(key, value){

    const next = goalsModule?.withGoal(savedGoals, key, value);
    if (!next) return;
    savedGoals = next;
    try { localStorage.setItem("nutrition-goals", JSON.stringify(next)); } catch {}
    showGoalsNote(false);
    import("./cloudSync.js")
        .then(({ pushToCloud }) => pushToCloud())
        .catch(error => console.warn("Nutrition cloud sync could not be completed:", error));

}

/* ==========================================
   Save / Load
========================================== */

function saveDay(){

    localStorage.setItem(
        "nutrition-" + getKey(currentDate),
        JSON.stringify(nutrition)
    );

    import("./cloudSync.js")
        .then(({ pushToCloud }) => pushToCloud())
        .catch(error => console.warn("Nutrition cloud sync could not be completed:", error));

}

function loadDay(){

    const key = getKey(currentDate);

    const saved = localStorage.getItem(
        "nutrition-" + key
    );

    nutrition = saved
        ? JSON.parse(saved)
        : createBlankDay();

    Object.keys(macros).forEach(m=>{

        if(typeof nutrition[m] !== "number"){

            nutrition[m]=0;

        }

    });

    if(!nutrition.foodLog){

        nutrition.foodLog = {
            breakfast:[],
            lunch:[],
            dinner:[],
            snacks:[]
        };

    }

    ["breakfast","lunch","dinner","snacks"].forEach(meal=>{

        if(!Array.isArray(nutrition.foodLog[meal])){

            nutrition.foodLog[meal] = [];

        }

    });

    updateDate();

    updateDisplay();

    renderAllFoodLogs();

}

/* ==========================================
   Date
========================================== */

function updateDate(){

    document.getElementById(

        "currentDate"

    ).textContent = currentDate.toLocaleDateString(

        "en-US",

        {

            weekday:"long",

            month:"long",

            day:"numeric",

            year:"numeric"

        }

    );

    const days = Math.ceil(

        (

            RACE_DAY -

            currentDate

        ) /

        86400000

    );

    // The race countdown is the coach's own race (js/role.js); clients
    // just see the date.
    let personalPlan = false;
    try { personalPlan = localStorage.getItem("sb-account-role") === "coach"; } catch {}

    document.getElementById(

        "countdown"

    ).innerHTML =

        !personalPlan ? "" :

        days >= 0

        ?

        days +

        " days until the Indianapolis Marathon"

        :

        `Race Complete ${window.icon ? window.icon("flag") : ""}`;

}

/* ==========================================
   Update UI
========================================== */

function updateDisplay(){

    Object.entries(macros).forEach(

        ([key,macro])=>{

            const value = nutrition[key];

            const goal = macro.goal;

            const percent = Math.min(

                value / goal * 100,

                100

            );

            const remaining = Math.max(

                goal - value,

                0

            );

            document.getElementById(

                key + "Value"

            ).textContent = value;

            document.getElementById(

                key + "Display"

            ).textContent = value;

            document.getElementById(

                key + "Goal"

            ).textContent =

                "Goal: " +

                goal +

                " " +

                macro.unit;

            document.getElementById(

                key + "Remaining"

            ).textContent =

                remaining +

                " " +

                macro.unit +

                " remaining";

            const bar = document.getElementById(

                key + "Progress"

            );

            bar.style.width =

                percent + "%";

            if(percent >= 100){

                bar.style.background =

                    "var(--green)";

            }

            else if(percent >= 75){

                bar.style.background =

                    "var(--yellow)";

            }

            else{

                bar.style.background =

                    macro.color;

            }

        }

    );

    document.getElementById(

        "breakfast"

    ).value = nutrition.breakfast;

    document.getElementById(

        "lunch"

    ).value = nutrition.lunch;

    document.getElementById(

        "dinner"

    ).value = nutrition.dinner;

    document.getElementById(

        "snacks"

    ).value = nutrition.snacks;

    

    

    renderRings();

    updateSummary();

}

/* ==========================================
   Ring summary (calories ring, protein / carbs / fat rings, water)
========================================== */

const QUICK_FOODS = [
    { id:"q-coffee", label:"Coffee", sub:"12 OZ", icon:"flame", grams:355,
      food:{ name:"Coffee, black", per100g:{ calories:1, protein:0.1, carbs:0, fat:0, sodium:2 } } },
    { id:"q-banana", label:"Banana", sub:"105 KCAL", icon:"apple", grams:118,
      food:{ name:"Banana", per100g:{ calories:89, protein:1.1, carbs:22.8, fat:0.3, sodium:1 } } },
    { id:"q-apple", label:"Apple", sub:"95 KCAL", icon:"apple", grams:182,
      food:{ name:"Apple", per100g:{ calories:52, protein:0.3, carbs:13.8, fat:0.2, sodium:1 } } },
    { id:"q-gel", label:"Gel", sub:"25 G CARBS", icon:"bolt", grams:40,
      food:{ name:"Energy gel", per100g:{ calories:250, protein:0, carbs:62.5, fat:0, sodium:250 } } },
    { id:"q-bar", label:"Bar", sub:"250 KCAL", icon:"utensils", grams:68,
      food:{ name:"Energy bar", per100g:{ calories:368, protein:14.7, carbs:63, fat:7.4, sodium:220 } } }
];

function mealForNow(){

    const h = new Date().getHours() + new Date().getMinutes() / 60;

    return h < 10.5 ? "breakfast" : h < 15 ? "lunch" : h < 20 ? "dinner" : "snacks";

}

function renderRings(){

    const host = document.getElementById("fuelSummary");

    if(!host){
        return;
    }

    const frac = key => macros[key].goal ? Math.min(nutrition[key] / macros[key].goal, 1) : 0;
    const left = Math.max(macros.calories.goal - nutrition.calories, 0);

    const pt = (a, r) => [170 + r * Math.cos(Math.PI * (1 - a)), 170 - r * Math.sin(Math.PI * (1 - a))];
    const arc = (a0, a1, r) => {
        const [x0, y0] = pt(a0, r);
        const [x1, y1] = pt(a1, r);
        return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
    };

    let ticks = "";

    for(let i = 0; i <= 20; i++){
        const major = i % 5 === 0;
        const [x1, y1] = pt(i / 20, 128);
        const [x2, y2] = pt(i / 20, major ? 142 : 138);
        ticks += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="rgba(236,230,212,${major ? .35 : .16})" stroke-width="${major ? 2 : 1}"/>`;
    }

    const f = frac("calories");

    const bar = (key, label, color) => `
        <div class="fx-hbar">
            <span class="fx-k">${label}</span>
            <div class="fx-track"><i style="width:${(frac(key) * 100).toFixed(0)}%;background:${color}"></i></div>
            <b>${nutrition[key]} / ${macros[key].goal} ${macros[key].unit}</b>
        </div>`;

    const tile = (id, icon, label, sub, attr) => `
        <button type="button" class="fx-tile" ${attr || `data-quick="${id}"`}>
            <span data-icon="${icon}"></span>
            <span><b>${label}</b><small>${sub}</small></span>
        </button>`;

    host.innerHTML = `
        <div class="fx-gauge">
            <svg viewBox="0 0 340 190" aria-hidden="true">
                <path d="${arc(0, 1, 150)}" fill="none" stroke="rgba(4,11,8,.6)" stroke-width="16" stroke-linecap="round"/>
                ${f > 0 ? `<path d="${arc(0, Math.max(f, .01), 150)}" fill="none" stroke="var(--primary)" stroke-width="16" stroke-linecap="round"/>` : ""}
                ${ticks}
            </svg>
            <div class="fx-gauge-c">
                <b>${left.toLocaleString()}</b>
                <span class="fx-k">kcal left of ${macros.calories.goal.toLocaleString()}</span>
            </div>
        </div>
        <div class="fx-bars">
            ${bar("protein", "Protein", "var(--sage)")}
            ${bar("carbs", "Carbs", "var(--primary)")}
            ${bar("fat", "Fat", "var(--stone)")}
            ${bar("water", "Water", "var(--cyan)")}
        </div>
        <div class="fx-k fx-tan">One tap</div>
        <div class="fx-tiles">
            ${tile("", "droplet", "Water", "+" + macros.water.step + " OZ", "data-water-add")}
            ${QUICK_FOODS.map(q => tile(q.id, q.icon, q.label, q.sub)).join("")}
        </div>
        <a class="fx-link" href="fueling.html">Plan fuel for a run &rsaquo;</a>`;

    import("./icons.js").then(m => m.hydrate());

}

/* ==========================================
   Add-food sheet (opened by the floating Log food button)
========================================== */

function selectMeal(meal){

    document.querySelectorAll(".meal-tab").forEach(tab => {
        tab.classList.toggle("active", tab.dataset.mealTab === meal);
    });

    document.querySelectorAll(".meal-card").forEach(card => {
        card.classList.toggle("active", card.dataset.mealPanel === meal);
    });

    const title = document.getElementById("addSheetTitle");

    if(title){
        title.textContent = meal[0].toUpperCase() + meal.slice(1);
    }

}

function openAddSheet(meal){

    const sheet = document.getElementById("addSheet");

    if(!sheet){
        return;
    }

    selectMeal(meal || mealForNow());
    sheet.hidden = false;
    document.body.classList.add("fx-sheet-open");

    document
        .querySelector(".meal-card.active .food-search-input")
        ?.focus({ preventScroll: true });

}

function closeAddSheet(){

    const sheet = document.getElementById("addSheet");

    if(sheet){
        sheet.hidden = true;
    }

    document.body.classList.remove("fx-sheet-open");

}

document.addEventListener("click", e => {

    if(e.target.closest("#logFoodBtn")){
        openAddSheet();
    }
    else if(e.target.closest("[data-sheet-close]")){
        closeAddSheet();
    }
    else if(e.target.closest("[data-meal-tab]")){
        selectMeal(e.target.closest("[data-meal-tab]").dataset.mealTab);
    }

});

document.addEventListener("keydown", e => {

    if(e.key === "Escape" && !document.getElementById("addSheet")?.hidden){
        closeAddSheet();
    }

});

const MEAL_NAMES = { breakfast:"Breakfast", lunch:"Lunch", dinner:"Dinner", snacks:"Snacks" };

function renderTimeline(){

    const host = document.getElementById("fuelTimeline");

    if(!host){
        return;
    }

    const rows = [];

    MEALS.forEach((meal, mealIndex) => {
        (nutrition.foodLog?.[meal] || []).forEach((entry, i) => rows.push({ meal, mealIndex, i, entry }));
    });

    rows.sort((a, b) =>
        (a.entry.time || "") === (b.entry.time || "")
            ? a.mealIndex - b.mealIndex || a.i - b.i
            : (a.entry.time || "00:00") < (b.entry.time || "00:00") ? -1 : 1);

    if(!rows.length){
        host.innerHTML = `
            <div class="fx-k fx-tan">Today so far</div>
            <p class="fx-empty">Nothing logged yet. Search above, scan a barcode, or tap a quick add.</p>`;
        return;
    }

    host.innerHTML = `
        <div class="fx-k fx-tan">Today so far</div>
        <div class="fx-tl">
            ${rows.map(({ meal, entry }) => `
                <div class="fx-ev">
                    <time>${entry.time || MEAL_NAMES[meal].slice(0, 5)}</time>
                    <i></i>
                    <div>
                        <strong>${escapeHtml(entry.name)}</strong>
                        <span>${entry.brand ? escapeHtml(entry.brand) + " · " : ""}${entry.grams} g · ${entry.carbs} g carbs</span>
                    </div>
                    <span class="fx-kc">${entry.calories}<small>KCAL</small></span>
                    <button type="button" class="food-log-remove" data-meal="${meal}" data-entry-id="${entry.id}" aria-label="Remove ${escapeHtml(entry.name)}">×</button>
                </div>`).join("")}
        </div>`;

}

document.addEventListener("click", e => {

    const quick = e.target.closest("[data-quick]");

    if(quick){

        const q = QUICK_FOODS.find(item => item.id === quick.dataset.quick);

        if(q){
            addFoodToLog(mealForNow(), { ...q.food, brand:"", source:"Quick add" }, q.grams);
        }

    }

});

document.addEventListener("click", e => {

    if(e.target.closest("[data-water-add]")){

        document
            .querySelector('.adjust-btn[data-macro="water"][data-action="plus"]')
            ?.click();

    }

});

/* ==========================================
   Summary & Score
========================================== */

function updateSummary(){

    let score = 0;

    const total = Object.keys(macros).length;

    let html = "";

    Object.entries(macros).forEach(([key,macro])=>{

        const percent = Math.min(

            nutrition[key] / macro.goal,

            1

        );

        score += percent;

        const remaining = Math.max(

            macro.goal - nutrition[key],

            0

        );

        html += `

            <div class="stat-row">

                <span class="stat-name">

                    ${macro.title}

                </span>

                <span class="stat-value">

                    ${remaining} ${macro.unit}

                </span>

            </div>

        `;

    });

    document.getElementById(

        "remainingCard"

    ).innerHTML =

        "<h3>Remaining today</h3>" +

        html;

    score = Math.round(

        score / total * 100

    );

    document.getElementById(

        "nutritionScore"

    ).textContent =

        score + "%";

    const message = document.getElementById(

        "scoreMessage"

    );

    if(score >= 95){

        message.textContent =

            "Outstanding! You're fully fueled.";

    }

    else if(score >= 80){

        message.textContent =

            "Great job. Keep it up.";

    }

    else if(score >= 60){

        message.textContent =

            "Solid progress today.";

    }

    else{

        message.textContent =

            "Let's keep fueling.";

    }

}

/* ==========================================
   Food Search & Log
========================================== */

const MEALS = ["breakfast","lunch","dinner","snacks"];

let lastSearchResults = {};
let pendingFood = {};
let searchDebounceTimers = {};

function debounce(fn, delay){

    let timer = null;

    return (...args) => {

        clearTimeout(timer);

        timer = setTimeout(() => fn(...args), delay);

    };

}

function renderFoodLog(meal){

    const container = document.getElementById("foodLog-" + meal);

    if(!container){
        return;
    }

    const entries = nutrition.foodLog[meal] || [];

    if(!entries.length){

        container.innerHTML = "";
        return;

    }

    container.innerHTML = entries.map(entry => `

        <div class="food-log-item">

            <div class="food-log-item-main">

                <strong>${escapeHtml(entry.name)}</strong>

                <span>

                    ${entry.brand ? escapeHtml(entry.brand) + " · " : ""}${entry.grams}g

                </span>

            </div>

            <div class="food-log-item-macros">

                ${entry.calories} cal · ${entry.protein}p · ${entry.carbs}c · ${entry.fat}f

            </div>

            <button

                class="food-log-remove"

                data-meal="${meal}"

                data-entry-id="${entry.id}"

                title="Remove">

                ×

            </button>

        </div>

    `).join("");

}

function renderAllFoodLogs(){

    MEALS.forEach(renderFoodLog);

    renderTimeline();

}

function escapeHtml(value){

    return String(value ?? "")
        .replaceAll("&","&amp;")
        .replaceAll("<","&lt;")
        .replaceAll(">","&gt;")
        .replaceAll('"',"&quot;")
        .replaceAll("'","&#039;");

}

function addFoodToLog(meal, food, grams){

    import("./foodSearch.js").then(({ scaleFood }) => {

        const scaled = scaleFood(food, grams);

        const entry = {
            id: crypto.randomUUID(),
            name: food.name,
            brand: food.brand,
            source: food.source,
            grams: Math.round(grams),
            time: new Date().toTimeString().slice(0, 5),
            ...scaled
        };

        nutrition.foodLog[meal].push(entry);

        ["calories","protein","carbs","fat","sodium"].forEach(key => {

            nutrition[key] = Math.round(
                (nutrition[key] || 0) + entry[key]
            );

        });

        saveDay();

        updateDisplay();

        renderFoodLog(meal);

        renderTimeline();

        clearFoodSearch(meal);

        closeAddSheet();

    });

}

function removeFoodFromLog(meal, entryId){

    const entries = nutrition.foodLog[meal] || [];

    const index = entries.findIndex(e => e.id === entryId);

    if(index === -1){
        return;
    }

    const entry = entries[index];

    ["calories","protein","carbs","fat","sodium"].forEach(key => {

        nutrition[key] = Math.max(
            0,
            Math.round((nutrition[key] || 0) - (entry[key] || 0))
        );

    });

    entries.splice(index, 1);

    saveDay();

    updateDisplay();

    renderFoodLog(meal);

    renderTimeline();

}

function clearFoodSearch(meal){

    const input = document.querySelector(
        `.food-search-input[data-meal="${meal}"]`
    );

    const results = document.querySelector(
        `.food-search-results[data-meal="${meal}"]`
    );

    if(input){
        input.value = "";
    }

    if(results){
        results.innerHTML = "";
    }

    delete pendingFood[meal];
    delete lastSearchResults[meal];

}

function renderSearchResults(meal, results){

    const container = document.querySelector(
        `.food-search-results[data-meal="${meal}"]`
    );

    if(!container){
        return;
    }

    lastSearchResults[meal] = results;

    if(!results.length){

        container.innerHTML = `

            <div class="food-search-empty">
                No matches. Try a different search.
            </div>

        `;

        return;

    }

    container.innerHTML = results.map((food, index) => `

        <div
            class="food-result"
            data-meal="${meal}"
            data-food-index="${index}">

            <div class="food-result-main">

                <strong>${escapeHtml(food.name)}</strong>

                <span>
                    ${food.brand ? escapeHtml(food.brand) + " · " : ""}${escapeHtml(food.source)}
                </span>

            </div>

            <div class="food-result-cals">
                ${food.per100g.calories} cal / 100g
            </div>

        </div>

    `).join("");

}

function renderFoodConfirm(meal){

    const container = document.querySelector(
        `.food-search-results[data-meal="${meal}"]`
    );

    const food = pendingFood[meal];

    if(!container || !food){
        return;
    }

    import("./foodSearch.js").then(({ scaleFood }) => {

        const grams = food._pendingGrams || food.servingGrams || 100;

        const scaled = scaleFood(food, grams);

        container.innerHTML = `

            <div class="food-confirm">

                <div class="food-confirm-name">
                    ${escapeHtml(food.name)}
                </div>

                <div class="food-confirm-row">

                    <input
                        type="number"
                        class="food-confirm-grams"
                        data-meal="${meal}"
                        min="1"
                        step="1"
                        value="${grams}">

                    <span>g</span>

                    ${food.servingDesc ? `<span class="food-confirm-serving">(${escapeHtml(food.servingDesc)})</span>` : ""}

                </div>

                <div
                    class="food-confirm-preview"
                    data-meal="${meal}">
                    ${scaled.calories} cal · ${scaled.protein}p · ${scaled.carbs}c · ${scaled.fat}f · ${scaled.sodium}mg sodium
                </div>

                <div class="food-confirm-actions">

                    <button
                        class="food-confirm-add"
                        data-meal="${meal}">
                        Add to ${meal[0].toUpperCase() + meal.slice(1)}
                    </button>

                    <button
                        class="food-confirm-cancel"
                        data-meal="${meal}">
                        Cancel
                    </button>

                </div>

            </div>

        `;

    });

}

function performSearch(meal, query){

    if(!query.trim()){

        const container = document.querySelector(
            `.food-search-results[data-meal="${meal}"]`
        );

        if(container){
            container.innerHTML = "";
        }

        return;

    }

    const container = document.querySelector(
        `.food-search-results[data-meal="${meal}"]`
    );

    if(container){

        container.innerHTML = `
            <div class="food-search-loading">Searching…</div>
        `;

    }

    import("./foodSearch.js").then(({ searchFoods }) => {

        searchFoods(query).then(results => {

            renderSearchResults(meal, results);

        });

    });

}

const runSearch = debounce(performSearch, 450);

document
    .querySelectorAll(".food-search-input")
    .forEach(input => {

        input.addEventListener("input", e => {

            const meal = e.target.dataset.meal;

            delete pendingFood[meal];

            runSearch(meal, e.target.value);

        });

    });

document
    .querySelectorAll(".food-scan-btn")
    .forEach(button => {

        button.addEventListener("click", () => {

            const meal = button.dataset.meal;

            import("./barcodeScanner.js").then(({ openBarcodeScanner }) => {

                openBarcodeScanner(code => {

                    const input = document.querySelector(
                        `.food-search-input[data-meal="${meal}"]`
                    );

                    if (input) {
                        input.value = code;
                    }

                    delete pendingFood[meal];
                    performSearch(meal, code);

                });

            });

        });

    });

document.addEventListener("click", e => {

    /* Meal tab switching */

    const mealTabEl = e.target.closest("[data-meal-tab]");

    if(mealTabEl){

        const meal = mealTabEl.dataset.mealTab;

        document.querySelectorAll(".meal-tab").forEach(tab => {
            tab.classList.toggle("active", tab.dataset.mealTab === meal);
        });

        document.querySelectorAll(".meal-card").forEach(card => {
            card.classList.toggle("active", card.dataset.mealPanel === meal);
        });

        return;

    }

    /* Clicking a search result -> show quantity confirm */

    const resultEl = e.target.closest(".food-result");

    if(resultEl){

        const meal = resultEl.dataset.meal;
        const index = Number(resultEl.dataset.foodIndex);
        const food = (lastSearchResults[meal] || [])[index];

        if(food){

            pendingFood[meal] = food;
            renderFoodConfirm(meal);

        }

        return;

    }

    /* Confirm-quantity Add button */

    if(e.target.matches(".food-confirm-add")){

        const meal = e.target.dataset.meal;

        const gramsInput = document.querySelector(
            `.food-confirm-grams[data-meal="${meal}"]`
        );

        const grams = Number(gramsInput?.value) || 100;

        const food = pendingFood[meal];

        if(food){
            addFoodToLog(meal, food, grams);
        }

        return;

    }

    /* Confirm-quantity Cancel button */

    if(e.target.matches(".food-confirm-cancel")){

        const meal = e.target.dataset.meal;

        clearFoodSearch(meal);

        return;

    }

    /* Remove a logged food item */

    if(e.target.matches(".food-log-remove")){

        removeFoodFromLog(
            e.target.dataset.meal,
            e.target.dataset.entryId
        );

        return;

    }

});

document.addEventListener("input", e => {

    if(e.target.matches(".food-confirm-grams")){

        const meal = e.target.dataset.meal;
        const food = pendingFood[meal];
        const grams = Number(e.target.value) || 1;

        if(!food){
            return;
        }

        food._pendingGrams = grams;

        const preview = document.querySelector(
            `.food-confirm-preview[data-meal="${meal}"]`
        );

        if(!preview){
            return;
        }

        import("./foodSearch.js").then(({ scaleFood }) => {

            const scaled = scaleFood(food, grams);

            preview.textContent =
                `${scaled.calories} cal · ${scaled.protein}p · ${scaled.carbs}c · ${scaled.fat}f · ${scaled.sodium}mg sodium`;

        });

    }

});

/* ==========================================
   Button Events
========================================== */

document.addEventListener(

    "click",

    async e=>{

        /* + and - buttons */

        if(

            e.target.matches(

                ".adjust-btn"

            )

        ){

            const macro =

                e.target.dataset.macro;

            const step =

                macros[macro].step;

            if(

                e.target.dataset.action ===

                "plus"

            ){

                nutrition[macro] += step;

            }

            else{

                nutrition[macro] = Math.max(

                    0,

                    nutrition[macro] - step

                );

            }

            saveDay();

            updateDisplay();

        }

        /* Goal Buttons */

        if(

            e.target.matches(

                ".goal-btn"

            )

        ){

            const macro =

                e.target.dataset.goal;

            const label = { calories: "calories", protein: "protein (g)", carbs: "carbs (g)", fat: "fat (g)" }[macro] || macro;

            const answer = window.SB?.prompt
                ? await window.SB.prompt("", { title: `Daily ${label} goal`, defaultValue: String(macros[macro].goal), maxLength: 6, confirmLabel: "Save goal" })
                : prompt("Enter new goal", macros[macro].goal);

            if (answer === null) return;

            const value = Number(answer);

            if(

                !isNaN(value) &&

                value > 0

            ){

                macros[macro].goal = value;

                saveGoal(macro, value);

                updateDisplay();

            }

        }

    }

);

/* ==========================================
   Notes
========================================== */

[

    "breakfast",

    "lunch",

    "dinner",

    "snacks"

].forEach(field=>{

    document

        .getElementById(field)

        .addEventListener(

            "input",

            e=>{

                nutrition[field] =

                    e.target.value;

                saveDay();

            }

        );

});

/* ==========================================
   Previous / Next Day
========================================== */

document

    .getElementById(

        "previousDay"

    )

    .addEventListener(

        "click",

        ()=>{

            currentDate.setDate(

                currentDate.getDate()-1

            );

            loadDay();

        }

);

document

    .getElementById(

        "nextDay"

    )

    .addEventListener(

        "click",

        ()=>{

            currentDate.setDate(

                currentDate.getDate()+1

            );

            loadDay();

        }

);

/* ==========================================
   Initialize
========================================== */

// Goals first, so a client never sees someone else's numbers flash up;
// again after cloud sync, which may bring goals set on another device.
applyGoals().then(() => {

    renderMacroCards();

    import("./cloudSync.js")
        .then(({ initCloudSync }) => initCloudSync().then(applyGoals).then(loadDay))
        .catch(error => {
            console.warn("Nutrition cloud sync could not be completed:", error);
            // Cloud sync failing (offline, Firebase SDK blocked, etc.)
            // shouldn't leave the page blank -- still load whatever's
            // already in localStorage.
            loadDay();
        });

});
