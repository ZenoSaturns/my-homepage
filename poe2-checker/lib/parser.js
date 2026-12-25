const SECTION = /^-+$/;

function normalizeName(value) {
  return String(value || "")
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function rarityOf(line) {
  const raw = line.split(":").slice(1).join(":").trim();
  const map = {
    Unique: "Unique",
    Rare: "Rare",
    Magic: "Magic",
    Normal: "Normal",
    传奇: "Unique",
    稀有: "Rare",
    魔法: "Magic",
    普通: "Normal",
  };
  return map[raw] || raw;
}

function classOf(line) {
  return line.split(":").slice(1).join(":").trim();
}

export function parseItemText(text) {
  const lines = String(text || "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trimEnd());
  const nonempty = lines.map((line) => line.trim()).filter(Boolean);
  if (!nonempty.length) {
    return { ok: false, error: "没有物品文本。" };
  }

  const classLine = nonempty.find((line) => /^(Item Class|物品类别|物品種類):/i.test(line));
  const rarityLine = nonempty.find((line) => /^(Rarity|稀有度):/i.test(line));
  if (!classLine || !rarityLine) {
    return { ok: false, error: "这不像游戏里复制的物品文本。请用 Ctrl+C 或 Ctrl+Alt+C 复制后再粘贴。" };
  }

  const rarityIndex = nonempty.indexOf(rarityLine);
  const name = nonempty[rarityIndex + 1] || "";
  const next = nonempty[rarityIndex + 2] || "";
  const baseType = next && !SECTION.test(next) && !next.includes(":") ? next : name;
  const itemClass = classOf(classLine);
  const rarity = rarityOf(rarityLine);

  let itemLevel = null;
  const mods = [];
  let advanced = false;
  let pendingTier = null;

  for (const line of nonempty) {
    const level = line.match(/^(Item Level|物品等级|物品等級):\s*(\d+)/i);
    if (level) itemLevel = Number(level[2]);

    if (line.startsWith("{") && line.endsWith("}")) {
      advanced = true;
      const tier = line.match(/(?:Tier|阶级):\s*(\d+)/i);
      pendingTier = tier ? Number(tier[1]) : null;
      continue;
    }
    if (SECTION.test(line) || line.includes(":")) continue;
    if (line === name || line === baseType) continue;
    if (/^(Corrupted|Mirrored|Unidentified|已腐化|已镜像)$/i.test(line)) continue;
    if (/^[\u4e00-\u9fff].*。$/.test(line)) continue;

    const cleaned = line
      .replace(/\s*\((?:implicit|enchant|rune|fractured|crafted|desecrated|scourge)\)\s*$/i, "")
      .replace(/\s*\((augmented|unmet)\)\s*$/i, "")
      .trim();
    if (!cleaned || cleaned.length < 3) continue;
    if (!/[0-9%]/.test(cleaned) && !/Level of all/i.test(cleaned)) continue;

    mods.push({
      text: cleaned,
      tier: pendingTier,
    });
    pendingTier = null;
  }

  return {
    ok: true,
    itemClass,
    rarity,
    name: normalizeName(name),
    baseType: normalizeName(baseType),
    itemLevel,
    advanced,
    mods,
    rawName: name,
  };
}

export function firstNumber(text, pattern) {
  const match = String(text).match(new RegExp(pattern, "i"));
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

export { normalizeName };
