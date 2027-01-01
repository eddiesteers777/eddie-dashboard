/* ==========================================
   Southbound — Your camp (#todayCamp on a player's Today)

   One slim line for a player in a camp, with a button to the Camp page
   (camp.html). Hidden when they are not in a camp or it is over.
   What to show: stripView / pickCamp in js/campInfoModel.js.
========================================== */

import { pickCamp, stripView } from "./campInfoModel.js";
import { esc } from "./homeworkView.js";

const isoToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export const todayCampHtml = (info, today) => { const v = stripView(info, today);
    return `<div class="tcamp"><div class="tcamp-main"><span class="tcamp-k">Your camp</span><h2>${esc(v.title)}</h2><p>${esc(v.sub)}</p></div>
        <a class="sb-btn sb-btn-primary" href="camp.html" aria-label="Camp info for ${esc(info.name)}">Camp info</a></div>`; };

async function init() {
    const el = document.getElementById("todayCamp");
    if (!el) return;
    const [{ profileAccess, meets }, { listMyCampInfo }] = await Promise.all([import("./navAccess.js"), import("./campInfo.js")]);
    const access = await profileAccess();
    if (!access || !meets("client+homework", access)) return;
    const today = isoToday();
    const info = pickCamp(await listMyCampInfo(), today);
    if (!info) return;
    el.innerHTML = todayCampHtml(info, today);
    el.classList.remove("tcamp-off");
}

if (typeof document !== "undefined") init().catch(error => console.warn("Southbound: camp isn't on Today.", error?.code || error));
