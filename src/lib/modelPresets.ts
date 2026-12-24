//! Parent-based starter templates for the "New model" gallery (26.x block/item models).

export type ModelPresetId = "cube" | "slab" | "stairs" | "door" | "plant" | "item";

export const MODEL_PRESETS: { id: ModelPresetId; label: string; desc: string; folder: "block" | "item" }[] = [
  { id: "cube", label: "Cube (full block)", desc: "All six faces, cube_all parent", folder: "block" },
  { id: "slab", label: "Slab", desc: "Bottom half block, slab parent", folder: "block" },
  { id: "stairs", label: "Stairs", desc: "Stair shape, stairs parent", folder: "block" },
  { id: "door", label: "Door", desc: "Door bottom half, door parent", folder: "block" },
  { id: "plant", label: "Plant / cross", desc: "Two crossed planes, cross parent", folder: "block" },
  { id: "item", label: "Item sprite", desc: "Flat item generated from a texture", folder: "item" },
];

/** JSON template for a preset. A hint texture is set so the model renders immediately; change it in the editor. */
export function presetModelJson(id: ModelPresetId): string {
  const doc: Record<string, unknown> = (() => {
    switch (id) {
      case "cube":
        return { parent: "minecraft:block/cube_all", textures: { all: "minecraft:block/oak_planks", particle: "#all" } };
      case "slab":
        return {
          parent: "minecraft:block/slab",
          textures: {
            bottom: "minecraft:block/oak_planks",
            top: "minecraft:block/oak_planks",
            side: "minecraft:block/oak_planks",
            particle: "#side",
          },
        };
      case "stairs":
        return {
          parent: "minecraft:block/stairs",
          textures: {
            bottom: "minecraft:block/oak_planks",
            top: "minecraft:block/oak_planks",
            side: "minecraft:block/oak_planks",
            particle: "#side",
          },
        };
      case "door":
        return {
          parent: "minecraft:block/door_bottom_left",
          textures: { top: "minecraft:block/oak_door_top", bottom: "minecraft:block/oak_door_bottom" },
        };
      case "plant":
        return { parent: "minecraft:block/cross", textures: { cross: "minecraft:block/oak_sapling" } };
      case "item":
        return { parent: "minecraft:item/generated", textures: { layer0: "minecraft:item/apple" } };
    }
  })();
  return JSON.stringify(doc, null, 2) + "\n";
}
