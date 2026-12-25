import test from "node:test";
import assert from "node:assert/strict";
import { parseItemText } from "../lib/parser.js";
import { evaluateItem } from "../lib/alerts.js";

const uniques = [
  { name: "Mageblood", baseType: "Utility Belt", divine: 439, listingCount: 3000, source: "poe.ninja" },
  { name: "The Pandemonius", baseType: "Lapis Amulet", divine: 0.8, listingCount: 100, source: "poe.ninja" },
];

const mageblood = `Item Class: Belts
Rarity: Unique
Mageblood
Utility Belt
--------
Requirements:
Level: 55
--------
Item Level: 68
--------
Has 3 Charm Slots
20% of Flask Recovery applied Instantly
Legacy of Topaz
--------
Corrupted`;

const valuableBoots = `Item Class: Boots
Rarity: Rare
Gloom March
Charmed Shoes
--------
Quality: +20% (augmented)
--------
Item Level: 71
--------
{ Prefix Modifier "Rotund" (Tier: 1) — Life }
+108(100–119) to maximum Life
{ Suffix Modifier "of Speed" (Tier: 1) — Speed }
30% increased Movement Speed
+12 to Strength`;

const cheapRare = `Item Class: Gloves
Rarity: Rare
Dragon Vise
Moulded Mitts
--------
Item Level: 44
--------
+39 to maximum Life
+39 to maximum Mana
+16 to Dexterity`;

const cheapUnique = `Item Class: Amulets
Rarity: Unique
The Pandemonius
Lapis Amulet
--------
Item Level: 60
--------
+20% to Cold Resistance`;

test("parses a unique and alerts when the reference price is high", () => {
  const item = parseItemText(mageblood);
  assert.equal(item.ok, true);
  assert.equal(item.rarity, "Unique");
  assert.equal(item.name, "Mageblood");
  const result = evaluateItem(item, uniques);
  assert.equal(result.alert, true);
  assert.equal(result.reasons[0].kind, "unique");
});

test("parses advanced rare text and alerts on movement speed", () => {
  const item = parseItemText(valuableBoots);
  assert.equal(item.advanced, true);
  assert.equal(item.mods.some((mod) => mod.tier === 1), true);
  const result = evaluateItem(item, uniques);
  assert.equal(result.alert, true);
  assert.equal(result.reasons.some((reason) => reason.title.includes("移动速度")), true);
});

test("does not alert on a low-value rare or a cheap unique", () => {
  const rare = evaluateItem(parseItemText(cheapRare), uniques);
  const unique = evaluateItem(parseItemText(cheapUnique), uniques);
  assert.equal(rare.alert, false);
  assert.equal(unique.alert, false);
});

test("rejects text that is not an item", () => {
  const item = parseItemText("just a chat line");
  assert.equal(item.ok, false);
});
