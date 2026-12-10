import type { Report, Match } from "../types/models.js";
const tokens = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .match(/[a-z0-9]+/g)
      ?.filter(
        (w) =>
          w.length > 1 &&
          !["the", "with", "and", "for", "was", "from"].includes(w),
      ),
  );
function similarity(a: string, b: string) {
  const x = tokens(a),
    y = tokens(b);
  const common = [...x].filter((t) => y.has(t)).length;
  return common / Math.max(1, new Set([...x, ...y]).size);
}
export function compare(a: Report, b: Report): Match | null {
  if (a.closed || b.closed || a.owner === b.owner || a.type === b.type)
    return null;
  const lost = a.type === "Lost" ? a : b,
    found = a.type === "Found" ? a : b;
  const signals: [string, number, number][] = [
    [
      "item description",
      34,
      similarity(a.name + " " + a.desc, b.name + " " + b.desc),
    ],
    ["item name", 16, similarity(a.name, b.name)],
    ["category", 10, Number(a.category === b.category)],
    ["location", 12, similarity(a.place, b.place)],
    [
      "brand",
      8,
      similarity(a.brand || a.attributes.brand, b.brand || b.attributes.brand),
    ],
    [
      "color",
      7,
      similarity(a.color || a.attributes.color, b.color || b.attributes.color),
    ],
    [
      "visual attributes",
      8,
      similarity(
        a.attributes.features.join(" "),
        b.attributes.features.join(" "),
      ),
    ],
    [
      "dates within three days",
      5,
      Number(Math.abs(Date.parse(a.date) - Date.parse(b.date)) <= 3 * 86400000),
    ],
  ];
  const score = Math.round(
    signals.reduce((sum, [, weight, strength]) => sum + weight * strength, 0),
  );
  return score >= 27
    ? {
        id: lost.id + "_" + found.id,
        lost: lost.id,
        found: found.id,
        owners: [lost.owner, found.owner],
        score,
        reasons: signals.filter((s) => s[2] > 0).map((s) => s[0]),
      }
    : null;
}
