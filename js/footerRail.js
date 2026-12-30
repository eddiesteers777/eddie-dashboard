/* ==========================================
   Southbound — footer photo rail

   A row of glass photo cards at the top of the public footer: soccer
   first, then running and strength. Swipe on a phone, arrows on a computer; every
   card is a link. The footer is copied into each public page, so the
   rail is added here once instead of being pasted into all of them.
   Photos are listed by filename: replace a file (and run
   scripts/build-images.py) and the card shows the new picture.
========================================== */

export const RAIL_CARDS = [
    { photo: "soccer-one-on-one", widths: [480, 800], tag: "Soccer", title: "One-on-one", href: "soccer.html",
      alt: "A player dribbling a ball through cones on a turf field", pos: "50% 60%" },
    { photo: "soccer-small-group", widths: [480, 800], tag: "Soccer", title: "Small group", href: "soccer.html?service=soccer_group",
      alt: "A player with a foot on the ball, two more balls and a cone on the grass", pos: "50% 60%" },
    { photo: "eddie-hero", widths: [560, 840], tag: "Online", title: "Running and strength", href: "coaching.html",
      alt: "A runner on a track at sunrise", pos: "60% 50%" },
];

/* The photo rail sells the services, so it shows only where someone may be looking for the other one
   (2026-12-30: the Soccer page already has these cards' content, so it left the list). Every other page goes from its
   call to action straight to the footer links. */
const SHOW = /^(coaching|about)\.html$/;

export function railHtml(cards = RAIL_CARDS) {
    const card = c => {
        const [small, large] = c.widths;
        return `<a class="pub-rail-card" href="${c.href}">` +
            `<img src="images/${c.photo}-${large}.webp" srcset="images/${c.photo}-${small}.webp ${small}w, images/${c.photo}-${large}.webp ${large}w" ` +
            `sizes="(max-width: 760px) 72vw, 340px" width="${large}" height="${Math.round(large * 0.625)}" loading="lazy" decoding="async" ` +
            `alt="${c.alt}" style="object-position:${c.pos}" onerror="this.remove()">` +
            `<span class="pub-rail-glass"><span><i>${c.tag}</i><b>${c.title}</b></span><em aria-hidden="true">&rarr;</em></span></a>`;
    };
    return `<div class="pub-rail-head"><h2>What I coach</h2>` +
        `<div class="pub-rail-nav"><button type="button" class="pub-rail-prev" aria-label="Scroll photos left">&larr;</button>` +
        `<button type="button" class="pub-rail-next" aria-label="Scroll photos right">&rarr;</button></div></div>` +
        `<div class="pub-rail-track" role="group" tabindex="0" aria-label="Soccer, running and strength">${cards.map(card).join("")}</div>`;
}

export function mountRail(doc = document, path = location.pathname) {
    const page = path.split("/").pop() || "home.html";
    if (!SHOW.test(page)) return;
    const footer = doc.querySelector(".pub-footer");
    if (!footer || footer.querySelector(".pub-rail")) return;
    const rail = doc.createElement("section");
    rail.className = "pub-rail";
    rail.setAttribute("aria-label", "Soccer, running and strength");
    rail.innerHTML = railHtml();
    footer.prepend(rail);
    const track = rail.querySelector(".pub-rail-track");
    const step = dir => track.scrollBy({ left: dir * track.clientWidth * 0.8, behavior: "smooth" });
    rail.querySelector(".pub-rail-prev").addEventListener("click", () => step(-1));
    rail.querySelector(".pub-rail-next").addEventListener("click", () => step(1));
}

if (typeof document !== "undefined") mountRail();
