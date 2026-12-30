/* ==========================================
   Southbound: the Upcoming events banner on the home page (the one place to change it)

   No date yet? Leave date as "" and the banner says "Date coming soon" with a "Tell me first" button.
   Once there is a date, fill in date ("2027-06-05"), time and place: the banner shows them and the
   button becomes "Save a spot". The day after the date, it goes back to "Date coming soon" by itself,
   so an old date never stays on the site.
========================================== */

export const GROUP_EVENT = {
    title: "Small group session",
    date: "",   // "YYYY-MM-DD"
    time: "",   // "9:00 to 10:30 AM"
    place: "",  // "Pelham"
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/* What the banner shows for an event on a given day (today is "YYYY-MM-DD" on the visitor's device). */
export function bannerState(event, today) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(event?.date || "");
    const d = m && new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const real = d && d.getMonth() === Number(m[2]) - 1 && event.date >= today;
    if (!real) return { dated: false, title: event?.title || "Small group session", top: "Date", big: "Soon", line: "Date coming soon", button: "Tell me first" };
    return {
        dated: true, title: event.title, top: MONTHS[d.getMonth()], big: String(d.getDate()),
        line: [DAYS[d.getDay()], event.time, event.place].filter(Boolean).join(", "), button: "Save a spot",
    };
}
