//! Path-based categories for the texture and model lists (vanilla 26.x folder taxonomy).

export type Cat = { id: string; label: string };

export const TEXTURE_CATS: Cat[] = [
  { id: "all", label: "All" },
  { id: "items", label: "Items" },
  { id: "blocks", label: "Blocks" },
  { id: "entity", label: "Entity" },
  { id: "armor", label: "Armor" },
  { id: "gui", label: "GUI / HUD" },
  { id: "particles", label: "Particles" },
  { id: "mob_effect", label: "Mob effects" },
  { id: "painting", label: "Paintings" },
  { id: "environment", label: "Environment" },
  { id: "font", label: "Font" },
  { id: "colormap", label: "Colormap" },
  { id: "other", label: "Other" },
];

/** Category of a pack texture from its path (`assets/<ns>/textures/<...>`). Unknown → "other". */
export function textureCategory(rel: string): string {
  const r = rel.replace(/\\/g, "/").toLowerCase();
  const i = r.indexOf("/textures/");
  if (i < 0) return "other";
  const seg = r.slice(i + "/textures/".length).split("/");
  switch (seg[0]) {
    case "item":
    case "items":
      return "items";
    case "block":
    case "blocks":
      return "blocks";
    case "entity":
      return "entity";
    case "gui":
      return "gui";
    case "particle":
      return "particles";
    case "mob_effect":
      return "mob_effect";
    case "painting":
    case "paintings":
      return "painting";
    case "environment":
      return "environment";
    case "font":
      return "font";
    case "colormap":
      return "colormap";
    case "models":
      return seg[1] === "armor" ? "armor" : "other";
    default:
      return "other";
  }
}

export const MODEL_CATS: Cat[] = [
  { id: "all", label: "All" },
  { id: "blocks", label: "Blocks" },
  { id: "items", label: "Items" },
  { id: "definitions", label: "Item definitions" },
  { id: "other", label: "Other" },
];

/** Category of a model list entry: pack rels (`block/x.json`), vanilla rels (`models/block/x.json`,
 *  `items/x.json`) and item definitions (`items/...`). */
export function modelCategory(rel: string): string {
  const r = rel.replace(/\\/g, "/").toLowerCase();
  if (r.startsWith("items/") || r.startsWith("assets/minecraft/items/")) return "definitions";
  const n = r.startsWith("models/")
    ? r.slice("models/".length)
    : r.startsWith("assets/minecraft/models/")
      ? r.slice("assets/minecraft/models/".length)
      : r;
  if (n.startsWith("block/")) return "blocks";
  if (n.startsWith("item/")) return "items";
  return "other";
}

/** Absolute path for a model list entry inside the pack (pack rel, "models/…", "items/…" or "assets/…"). */
export function modelPackPath(packDir: string, rel: string): string {
  const sep = packDir.includes("\\") ? "\\" : "/";
  const base = packDir.replace(/[\\/]+$/, "");
  const r = rel.replace(/\\/g, "/").replace(/^\/+/, "");
  if (r.startsWith("assets/")) return base + sep + r.replace(/\//g, sep);
  if (r.startsWith("items/") || r.startsWith("models/")) return base + sep + "assets" + sep + "minecraft" + sep + r.replace(/\//g, sep);
  return base + sep + "assets" + sep + "minecraft" + sep + "models" + sep + r.replace(/\//g, sep);
}
