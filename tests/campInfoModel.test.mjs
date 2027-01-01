import test from "node:test";
import assert from "node:assert/strict";
import { cleanInfo, infoError, campDays, pickCamp, stripView, dayRows, campOver, shortDates, mapsUrl, toText } from "../js/campInfoModel.js";

const camp = { name: "Summer camp", startDate: "2027-07-27", endDate: "2027-07-29", time: "9:00 to 12:00", place: "Park, Field 2", days: ["First touch", "Dribbling"], bring: ["Cleats"], note: "" };

test("cleanInfo turns text boxes into trimmed lists and drops blank lines", () => {
    const c = cleanInfo({ name: " Camp ", days: "One\n\n  Two  \r\nThree", bring: "Cleats\n\n", time: " 9 " });
    assert.deepEqual(c.days, ["One", "Two", "Three"]);
    assert.deepEqual(c.bring, ["Cleats"]);
    assert.equal(c.name, "Camp"); assert.equal(c.time, "9");
    assert.deepEqual(cleanInfo({ days: ["a", " "] }).days, ["a"]);
    assert.equal(toText(c.days), "One\nTwo\nThree");
});

test("infoError matches the rules' limits", () => {
    assert.equal(infoError({ name: "x" }), "");
    assert.match(infoError({ time: "x".repeat(81) }), /time/);
    assert.match(infoError({ place: "x".repeat(161) }), /field/);
    assert.match(infoError({ days: Array(11).fill("a").join("\n") }), /days/);
    assert.match(infoError({ days: "x".repeat(121) }), /day/);
    assert.match(infoError({ bring: Array(21).fill("a").join("\n") }), /bring/);
    assert.match(infoError({ bring: "x".repeat(61) }), /bring|thing/);
    assert.match(infoError({ note: "x".repeat(401) }), /note/);
    assert.equal(infoError({ days: Array(10).fill("a").join("\n"), bring: Array(20).fill("a").join("\n"), note: "x".repeat(400) }), "");
});

test("a camp day gets its focus line by position, from the first day", () => {
    const d = campDays(camp);
    assert.deepEqual(d.map(x => x.iso), ["2027-07-27", "2027-07-28", "2027-07-29"]);
    assert.deepEqual(d.map(x => x.focus), ["First touch", "Dribbling", ""]);
    assert.equal(campDays({ ...camp, endDate: "" }).length, 1);
    assert.equal(campDays({ startDate: "2027-07-01", endDate: "2027-09-30", days: [] }).length, 10);
    assert.deepEqual(campDays({ days: ["a"] }), [{ iso: "", focus: "a" }]);
});

test("a camp is shown until the day after its last day", () => {
    assert.equal(campOver(camp, "2027-07-29"), false);
    assert.equal(campOver(camp, "2027-07-30"), true);
    assert.equal(campOver({ name: "x" }, "2099-01-01"), false);
    const later = { ...camp, name: "B", startDate: "2027-08-10", endDate: "2027-08-12" };
    assert.equal(pickCamp([later, camp], "2027-07-01").name, "Summer camp");
    assert.equal(pickCamp([camp], "2027-08-01"), null);
    assert.equal(pickCamp([], "2027-08-01"), null);
});

test("the Today line says what is true for the day", () => {
    assert.equal(stripView(camp, "2027-07-01").title, "Starts Tue, Jul 27");
    assert.equal(stripView(camp, "2027-07-26").title, "Camp starts tomorrow");
    assert.equal(stripView(camp, "2027-07-28").title, "Camp today");
    assert.equal(stripView(camp, "2027-07-01").sub, "9:00 to 12:00 \u00b7 Park, Field 2");
    const bare = { name: "Summer camp", startDate: "", endDate: "" };
    assert.deepEqual(stripView(bare, "2027-07-01"), { title: "Details are on the way", sub: "Summer camp" });
});

test("day rows mark today; dates and the map link read plainly", () => {
    const rows = dayRows(camp, "2027-07-28");
    assert.equal(rows.find(r => r.today).focus, "Dribbling");
    assert.equal(shortDates(camp), "Tue, Jul 27 to Thu, Jul 29");
    assert.equal(shortDates({ startDate: "2027-07-27", endDate: "2027-07-27" }), "Jul 27");
    assert.equal(shortDates({}), "");
    assert.equal(mapsUrl(""), "");
    assert.match(mapsUrl("Park & Rec"), /query=Park%20%26%20Rec$/);
});
