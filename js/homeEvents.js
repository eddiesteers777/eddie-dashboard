/* Southbound: fills the Upcoming events banner on the home page from js/upcomingEvents.js. */
import { GROUP_EVENT, bannerState } from "./upcomingEvents.js";

const row = document.querySelector("#sbeBanner .sbe-group");
if (row) {
    const now = new Date(), pad = n => String(n).padStart(2, "0");
    const s = bannerState(GROUP_EVENT, `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`);
    row.querySelector(".sbe-tile i").textContent = s.top;
    row.querySelector(".sbe-tile b").textContent = s.big;
    row.querySelector(".sbe-txt b").textContent = s.title;
    row.querySelector(".sbe-txt span").textContent = s.line;
    row.querySelector(".sbe-btn").textContent = s.button;
    row.classList.toggle("is-dated", s.dated);
}
