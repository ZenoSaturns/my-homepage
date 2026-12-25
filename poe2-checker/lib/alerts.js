import { AFFIXES, slotMatches } from "./affixes.js";
import { firstNumber, normalizeName } from "./parser.js";

export const UNIQUE_ALERT_DIVINE = 1;

export function findUniquePrice(uniques, item) {
  const name = normalizeName(item.name).toLowerCase();
  const base = normalizeName(item.baseType).toLowerCase();
  const matches = (uniques || []).filter((row) => normalizeName(row.name).toLowerCase() === name);
  if (!matches.length) return null;
  const byBase = matches.find((row) => normalizeName(row.baseType).toLowerCase() === base);
  return byBase || matches.slice().sort((a, b) => (b.divine || 0) - (a.divine || 0))[0];
}

export function evaluateItem(item, uniques) {
  if (!item?.ok) {
    return { alert: false, reasons: [], item };
  }

  const reasons = [];
  let unique = null;

  if (item.rarity === "Unique") {
    unique = findUniquePrice(uniques, item);
    if (unique && unique.divine >= UNIQUE_ALERT_DIVINE) {
      reasons.push({
        kind: "unique",
        title: `${unique.name} 参考价约 ${formatDivine(unique.divine)} 神圣石`,
        detail: `基底 ${unique.baseType || item.baseType}，挂单约 ${unique.listingCount ?? "?"} 条。来源 ${unique.source}。这是均价，个别 roll 可能差很多。`,
        trade: {
          name: unique.name,
          type: unique.baseType || item.baseType,
          rarity: "unique",
        },
      });
    }
  }

  if (item.rarity === "Rare" || item.rarity === "Magic") {
    for (const rule of AFFIXES) {
      if (!slotMatches(rule, item.itemClass)) continue;
      for (const mod of item.mods) {
        const plain = mod.text.replace(/\(\d+(?:\.\d+)?[–-]\d+(?:\.\d+)?\)/g, "");
        const value = firstNumber(plain, rule.pattern);
        if (value == null || value < rule.min) continue;
        reasons.push({
          kind: "affix",
          title: `${rule.label} ${value}，达到提醒门槛 ${rule.min}`,
          detail: `${mod.text}${mod.tier ? `（阶级 ${mod.tier}）` : ""}。${rule.note}`,
          trade: {
            rarity: item.rarity === "Rare" ? "rare" : "magic",
            categoryHint: item.itemClass,
            stats: [{ id: rule.statId, min: rule.min }],
          },
        });
      }
    }
  }

  return {
    alert: reasons.length > 0,
    reasons,
    unique,
    item,
  };
}

export function formatDivine(value) {
  if (!Number.isFinite(value)) return "?";
  if (value >= 10) return value.toFixed(1);
  if (value >= 1) return value.toFixed(2);
  return value.toFixed(3);
}
