import { useEffect, useMemo, useRef, useState } from "react";
import { api, joinPath, type TextureEntry } from "../api";
import { TEXTURE_CATS, textureCategory } from "../lib/categories";
import { Icon } from "./Icon";

/* A lightweight visual editor for Minecraft model JSON files.
   Renders the model's elements (cubes) with their textures in an isometric view and exposes
   from/to/rotation/faces fields as form inputs instead of raw JSON. */

type Vec3 = [number, number, number];

export type Face = {
  uv?: number[];
  texture?: string;
  rotation?: number;
  cullface?: string;
  tintindex?: number;
};

export type Rotation = { origin?: number[]; axis?: string; angle?: number; rescale?: boolean };

export type ModelElement = {
  from?: number[];
  to?: number[];
  rotation?: Rotation;
  shade?: boolean;
  faces?: Record<string, Face>;
  name?: string;
};

export type ModelJson = {
  parent?: string;
  textures?: Record<string, string>;
  elements?: ModelElement[];
  [key: string]: unknown;
};

type ParentGeometry = {
  /** Elements inherited from the nearest ancestor that defines geometry (block/stairs, door_bottom_left…). */
  elements: ModelElement[] | null;
  /** Texture variables inherited from ancestors (own variables override these). */
  inherited: Record<string, string>;
  /** Name of the ancestor the geometry came from, e.g. "block/stairs". */
  from: string | null;
};

function splitModelRef(ref: string): { ns: string; path: string } {
  const i = ref.indexOf(":");
  if (i > 0) return { ns: ref.slice(0, i), path: ref.slice(i + 1) };
  return { ns: "minecraft", path: ref };
}

const FACES = ["north", "south", "east", "west", "up", "down"] as const;
type FaceName = (typeof FACES)[number];

const SHADE: Record<FaceName, number> = { up: 0, south: 0.08, east: 0.18, north: 0.14, west: 0.26, down: 0.45 };

const num3 = (v: unknown, fallback: Vec3): Vec3 => {
  if (Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === "number")) return [v[0], v[1], v[2]];
  return fallback;
};

const round = (n: number) => Math.round(n * 1000) / 1000;

function rotatePoint(p: Vec3, rot?: Rotation): Vec3 {
  if (!rot || !rot.angle) return p;
  const o = num3(rot.origin, [8, 8, 8]);
  const axis = rot.axis ?? "y";
  const a = (-rot.angle * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  let x = p[0] - o[0];
  let y = p[1] - o[1];
  let z = p[2] - o[2];
  if (axis === "x") {
    const ny = y * c - z * s;
    const nz = y * s + z * c;
    y = ny;
    z = nz;
  } else if (axis === "z") {
    const nx = x * c - y * s;
    const ny = x * s + y * c;
    x = nx;
    y = ny;
  } else {
    const nx = x * c + z * s;
    const nz = -x * s + z * c;
    x = nx;
    z = nz;
  }
  return [x + o[0], y + o[1], z + o[2]];
}

/** The four corners of each face in UV order: top-left, top-right, bottom-right, bottom-left. */
function faceCorners(f: Vec3, t: Vec3, face: FaceName): Vec3[] {
  const [x0, y0, z0] = f;
  const [x1, y1, z1] = t;
  switch (face) {
    case "up":
      return [
        [x0, y1, z0],
        [x0, y1, z1],
        [x1, y1, z1],
        [x1, y1, z0],
      ];
    case "down":
      return [
        [x0, y0, z1],
        [x1, y0, z1],
        [x1, y0, z0],
        [x0, y0, z0],
      ];
    case "north":
      return [
        [x1, y1, z0],
        [x0, y1, z0],
        [x0, y0, z0],
        [x1, y0, z0],
      ];
    case "south":
      return [
        [x0, y1, z1],
        [x1, y1, z1],
        [x1, y0, z1],
        [x0, y0, z1],
      ];
    case "west":
      return [
        [x0, y1, z1],
        [x0, y1, z0],
        [x0, y0, z0],
        [x0, y0, z1],
      ];
    case "east":
      return [
        [x1, y1, z0],
        [x1, y1, z1],
        [x1, y0, z1],
        [x1, y0, z0],
      ];
  }
}

function defaultUv(f: Vec3, t: Vec3, face: FaceName): [number, number, number, number] {
  const dx = Math.abs(t[0] - f[0]);
  const dy = Math.abs(t[1] - f[1]);
  const dz = Math.abs(t[2] - f[2]);
  if (face === "up" || face === "down") return [0, 0, dx, dz];
  if (face === "east" || face === "west") return [0, 0, dz, dy];
  return [0, 0, dx, dy];
}

/** Resolve a texture variable to the underlying reference (following "#var" aliases). */
function resolveRef(textures: Record<string, string>, ref?: string, depth = 0): string | null {
  if (!ref || depth > 12) return null;
  if (ref.startsWith("#")) {
    const next = textures[ref.slice(1)];
    return next ? resolveRef(textures, next, depth + 1) : null;
  }
  return ref;
}

/** Turn a texture reference ("minecraft:block/oak_planks" / "block/oak_planks") into a pack-relative PNG path. */
function refToRel(ref: string): string | null {
  let r = ref.trim();
  if (r.startsWith("minecraft:")) r = r.slice("minecraft:".length);
  if (r.includes(":")) return null; // another namespace: not handled here
  if (r.endsWith(".png")) r = r.slice(0, -4);
  if (!r) return null;
  return `assets/minecraft/textures/${r}.png`;
}

const firstVar = (textures: Record<string, string>, names: string[]): string | null => {
  for (const n of names) if (n in textures) return `#${n}`;
  const k = Object.keys(textures)[0];
  return k ? `#${k}` : null;
};

/** When the model has no elements of its own (it inherits a parent cube), preview as a full cube. */
function effectiveElements(model: ModelJson): ModelElement[] {
  if (model.elements && model.elements.length > 0) return model.elements;
  const tx = model.textures ?? {};
  const all = firstVar(tx, ["all"]);
  const top = firstVar(tx, ["up", "top", "end"]) ?? all;
  const side = firstVar(tx, ["side", "north", "front"]) ?? all;
  const bottom = firstVar(tx, ["down", "bottom"]) ?? all;
  const faces: Record<string, Face> = {};
  if (top) faces.up = { texture: top };
  if (bottom) faces.down = { texture: bottom };
  if (side) {
    faces.north = { texture: side };
    faces.south = { texture: side };
    faces.east = { texture: side };
    faces.west = { texture: side };
  }
  return [{ from: [0, 0, 0], to: [16, 16, 16], faces }];
}

function imgFromDataUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("decode failed"));
    img.src = url;
  });
}

export type View = { yaw: number; pitch: number; zoom: number };
export const DEFAULT_VIEW: View = { yaw: 45, pitch: 35.264, zoom: 1 };
const VIEW_S = 17;

function viewBasis(view: View) {
  const yaw = (view.yaw * Math.PI) / 180;
  const pitch = (view.pitch * Math.PI) / 180;
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const cam: Vec3 = [cp * Math.sin(yaw), sp, cp * Math.cos(yaw)];
  let rx = cam[2];
  let rz = -cam[0];
  const rl = Math.hypot(rx, rz) || 1;
  rx /= rl;
  rz /= rl;
  const right: Vec3 = [rx, 0, rz];
  const up: Vec3 = [
    cam[1] * right[2] - cam[2] * right[1],
    cam[2] * right[0] - cam[0] * right[2],
    cam[0] * right[1] - cam[1] * right[0],
  ];
  return { cam, right, up };
}

function projectWith(p: Vec3, b: ReturnType<typeof viewBasis>, view: View) {
  const rx = p[0] - 8;
  const ry = p[1] - 8;
  const rz = p[2] - 8;
  const s = VIEW_S * view.zoom;
  return {
    x: 300 + (rx * b.right[0] + ry * b.right[1] + rz * b.right[2]) * s,
    y: 300 - (rx * b.up[0] + ry * b.up[1] + rz * b.up[2]) * s,
    depth: rx * b.cam[0] + ry * b.cam[1] + rz * b.cam[2],
  };
}

function pointInPoly(x: number, y: number, pts: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0];
    const yi = pts[i][1];
    const xj = pts[j][0];
    const yj = pts[j][1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi) inside = !inside;
  }
  return inside;
}

/** Topmost element under a canvas point (canvas coordinates 0..600), or null. */
function hitTestElement(px: number, py: number, els: ModelElement[], view: View): number | null {
  const b = viewBasis(view);
  let best: { index: number; depth: number } | null = null;
  els.forEach((el, index) => {
    const f = num3(el.from, [0, 0, 0]);
    const t = num3(el.to, [16, 16, 16]);
    const faces = el.faces ?? {};
    for (const fn of FACES) {
      if (!faces[fn]) continue;
      const corners = faceCorners(f, t, fn).map((c) => rotatePoint(c, el.rotation));
      const proj = corners.map((c) => projectWith(c, b, view));
      const pts = proj.map((q) => [q.x, q.y] as [number, number]);
      if (!pointInPoly(px, py, pts)) continue;
      const depth = proj.reduce((a, q) => a + q.depth, 0) / 4;
      if (!best || depth > best.depth) best = { index, depth };
    }
  });
  return best ? (best as { index: number }).index : null;
}

/** Projected face-centre handles of an element (for drag-to-resize). */
function faceHandlesFor(el: ModelElement, view: View) {
  const f = num3(el.from, [0, 0, 0]);
  const t = num3(el.to, [16, 16, 16]);
  const b = viewBasis(view);
  const out: { face: FaceName; axis: 0 | 1 | 2; positive: boolean; x: number; y: number }[] = [];
  for (const face of FACES) {
    const corners = faceCorners(f, t, face).map((c) => rotatePoint(c, el.rotation));
    const proj = corners.map((c) => projectWith(c, b, view));
    const x = proj.reduce((a, q) => a + q.x, 0) / 4;
    const y = proj.reduce((a, q) => a + q.y, 0) / 4;
    const axis: 0 | 1 | 2 = face === "north" || face === "south" ? 2 : face === "west" || face === "east" ? 0 : 1;
    const positive = face === "south" || face === "east" || face === "up";
    out.push({ face, axis, positive, x, y });
  }
  return out;
}

function drawScene(
  canvas: HTMLCanvasElement,
  model: ModelJson,
  images: Record<string, HTMLImageElement | null>,
  selected: number | null,
  view: View,
  handleEl: ModelElement | null = null,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const W = (canvas.width = 600);
  const H = (canvas.height = 600);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.imageSmoothingEnabled = false;

  // subtle checkerboard so transparent areas read as transparent
  ctx.fillStyle = "rgba(127,127,127,0.08)";
  for (let y = 0; y < H; y += 24) for (let x = 0; x < W; x += 24) if (((x + y) / 24) % 2 === 0) ctx.fillRect(x, y, 24, 24);

  const textures = model.textures ?? {};
  const ownEls = model.elements ?? [];
  const isFlatItem =
    ownEls.length === 0 &&
    ("layer0" in textures || (typeof model.parent === "string" && model.parent.startsWith("builtin/")));
  if (isFlatItem) {
    const img = images["layer0"] ?? images[Object.keys(textures).find((k) => images[k]) ?? ""] ?? null;
    if (img) {
      const s = 400;
      ctx.drawImage(img, (W - s) / 2, (H - s) / 2, s, s);
    } else {
      ctx.fillStyle = "rgba(148,163,184,0.85)";
      ctx.font = "18px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Flat item sprite — texture could not be loaded", W / 2, H / 2);
    }
    return;
  }

  const b = viewBasis(view);
  const els = effectiveElements(model);

  type DrawFace = {
    pts: [number, number][];
    depth: number;
    img: HTMLImageElement | null;
    uv: [number, number, number, number];
    shade: number;
    sel: boolean;
  };
  const draws: DrawFace[] = [];

  els.forEach((el, elIndex) => {
    const f = num3(el.from, [0, 0, 0]);
    const t = num3(el.to, [16, 16, 16]);
    const faces = el.faces ?? {};
    for (const faceName of FACES) {
      const face = faces[faceName];
      if (!face) continue;
      const corners = faceCorners(f, t, faceName).map((c) => rotatePoint(c, el.rotation));
      const proj = corners.map((c) => projectWith(c, b, view));
      const pts = proj.map((q) => [q.x, q.y] as [number, number]);
      const depth = proj.reduce((a, q) => a + q.depth, 0) / 4;
      let img: HTMLImageElement | null = null;
      if (face.texture) {
        const key = face.texture.startsWith("#") ? face.texture.slice(1) : null;
        img = (key && images[key]) || null;
        if (!img && key) {
          const resolved = resolveRef(textures, face.texture);
          if (resolved) img = images[resolved] ?? null;
        }
      }
      const uvRaw = Array.isArray(face.uv) && face.uv.length === 4 ? (face.uv as number[]) : defaultUv(f, t, faceName);
      const uv: [number, number, number, number] = [
        Math.min(uvRaw[0], uvRaw[2]),
        Math.min(uvRaw[1], uvRaw[3]),
        Math.max(uvRaw[0], uvRaw[2]),
        Math.max(uvRaw[1], uvRaw[3]),
      ];
      draws.push({ pts, depth, img, uv, shade: SHADE[faceName], sel: elIndex === selected });
    }
  });

  draws.sort((a, c) => a.depth - c.depth);

  const crop = document.createElement("canvas");
  const cctx = crop.getContext("2d");
  for (const d of draws) {
    const [tl, tr, , bl] = d.pts;
    let textured = false;
    if (d.img && cctx && d.img.width > 0 && d.img.height > 0) {
      const sx = Math.max(0, Math.min(d.img.width - 1, Math.round((d.uv[0] * d.img.width) / 16)));
      const sy = Math.max(0, Math.min(d.img.height - 1, Math.round((d.uv[1] * d.img.height) / 16)));
      const ex = Math.max(sx + 1, Math.min(d.img.width, Math.round((d.uv[2] * d.img.width) / 16)));
      const ey = Math.max(sy + 1, Math.min(d.img.height, Math.round((d.uv[3] * d.img.height) / 16)));
      const sw = ex - sx;
      const sh = ey - sy;
      crop.width = sw;
      crop.height = sh;
      cctx.imageSmoothingEnabled = false;
      cctx.clearRect(0, 0, sw, sh);
      cctx.drawImage(d.img, sx, sy, sw, sh, 0, 0, sw, sh);
      const ux = (tr[0] - tl[0]) / sw;
      const uy = (tr[1] - tl[1]) / sw;
      const vx = (bl[0] - tl[0]) / sh;
      const vy = (bl[1] - tl[1]) / sh;
      ctx.save();
      ctx.setTransform(ux, uy, vx, vy, tl[0], tl[1]);
      ctx.drawImage(crop, 0, 0);
      ctx.restore();
      textured = true;
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    ctx.moveTo(d.pts[0][0], d.pts[0][1]);
    for (let i = 1; i < d.pts.length; i++) ctx.lineTo(d.pts[i][0], d.pts[i][1]);
    ctx.closePath();
    if (!textured) {
      ctx.fillStyle = `rgba(148,163,184,${0.28 - d.shade * 0.25})`;
      ctx.fill();
    } else if (d.shade > 0) {
      ctx.fillStyle = `rgba(0,0,0,${d.shade})`;
      ctx.fill();
    }
    ctx.lineWidth = d.sel ? 2.5 : 1;
    ctx.strokeStyle = d.sel ? "rgba(245,158,11,0.95)" : "rgba(255,255,255,0.12)";
    ctx.stroke();
    ctx.restore();
  }

  if (draws.length === 0) {
    ctx.fillStyle = "rgba(148,163,184,0.8)";
    ctx.font = "18px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("No faces to show — add a cube or a face texture.", W / 2, H / 2);
  }

  // drag-to-resize handles on the selected cube's faces
  if (handleEl) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (const h of faceHandlesFor(handleEl, view)) {
      ctx.save();
      ctx.fillStyle = "rgba(245,158,11,0.95)";
      ctx.strokeStyle = "rgba(255,255,255,0.92)";
      ctx.lineWidth = 1.5;
      ctx.fillRect(h.x - 4.5, h.y - 4.5, 9, 9);
      ctx.strokeRect(h.x - 4.5, h.y - 4.5, 9, 9);
      ctx.restore();
    }
  }
}

type PresetKind = "cube" | "slab_bottom" | "slab_top" | "stairs" | "door" | "post" | "plant";

/** Ready-made cube sets for the "+ Part" chips (shapes follow vanilla block/{stairs,door,cross}). */
function buildPreset(kind: PresetKind, tex: string | null): ModelElement[] {
  const allFaces = (): Record<string, Face> => {
    const f: Record<string, Face> = {};
    if (tex) for (const fn of FACES) f[fn] = { texture: tex };
    return f;
  };
  const box = (from: Vec3, to: Vec3): ModelElement => ({ from, to, faces: allFaces() });
  switch (kind) {
    case "cube":
      return [box([0, 0, 0], [16, 16, 16])];
    case "slab_bottom":
      return [box([0, 0, 0], [16, 8, 16])];
    case "slab_top":
      return [box([0, 8, 0], [16, 16, 16])];
    case "stairs":
      return [box([0, 0, 0], [16, 8, 16]), box([8, 8, 0], [16, 16, 16])];
    case "door":
      return [box([0, 0, 0], [3, 16, 16])];
    case "post":
      return [box([6, 0, 6], [10, 16, 10])];
    case "plant": {
      const ftxt = tex ? { texture: tex } : {};
      return [
        {
          from: [0.8, 0, 8],
          to: [15.2, 16, 8],
          rotation: { origin: [8, 8, 8], axis: "y", angle: 45, rescale: true },
          shade: false,
          faces: {
            north: { uv: [0, 0, 16, 16], ...ftxt },
            south: { uv: [0, 0, 16, 16], ...ftxt },
          },
        },
        {
          from: [8, 0, 0.8],
          to: [8, 16, 15.2],
          rotation: { origin: [8, 8, 8], axis: "y", angle: 45, rescale: true },
          shade: false,
          faces: {
            west: { uv: [0, 0, 16, 16], ...ftxt },
            east: { uv: [0, 0, 16, 16], ...ftxt },
          },
        },
      ];
    }
  }
}

const thumbCache = new Map<string, string>();

/** 20px preview of a pack or vanilla texture (cached across the session). */
function TexThumb({ packDir, rel, src }: { packDir: string; rel: string; src: "pack" | "vanilla" }) {
  const [url, setUrl] = useState<string>(() => thumbCache.get(`${src}:${rel}`) ?? "");
  useEffect(() => {
    if (!rel) {
      setUrl("");
      return;
    }
    const key = `${src}:${rel}`;
    const cached = thumbCache.get(key);
    if (cached) {
      setUrl(cached);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const b64 = src === "pack" ? (await api.loadTexture(joinPath(packDir, rel))).b64 : await api.vanillaAssetB64(rel);
        const data = `data:image/png;base64,${b64}`;
        thumbCache.set(key, data);
        if (!cancelled) setUrl(data);
      } catch {
        if (!cancelled) setUrl("");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [packDir, rel, src]);
  if (!rel) return null;
  return <span className="var-thumb mv-thumb-sm">{url ? <img src={url} alt="" className="pixelated" /> : null}</span>;
}

function NumInput({
  value,
  onChange,
  step = 0.5,
  title,
}: {
  value: number;
  onChange: (n: number) => void;
  step?: number;
  title?: string;
}) {
  return (
    <input
      className="mv-num"
      type="number"
      step={step}
      value={Number.isFinite(value) ? value : 0}
      title={title}
      onChange={(e) => {
        const n = parseFloat(e.target.value);
        if (Number.isFinite(n)) onChange(n);
      }}
    />
  );
}

export function ModelVisual({
  value,
  onChange,
  packDir,
  modelRel,
  onOpenModel,
}: {
  value: ModelJson;
  onChange: (next: ModelJson) => void;
  packDir: string;
  modelRel?: string;
  onOpenModel?: (rel: string) => void;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const [pickList, setPickList] = useState<{ ref: string; rel: string; src: "pack" | "vanilla" }[] | null>(null);
  const [pickQuery, setPickQuery] = useState("");
  const [pickScope, setPickScope] = useState<"all" | "pack" | "vanilla">("all");
  const [pickCat, setPickCat] = useState("all");
  const [allFaceVar, setAllFaceVar] = useState("");
  const [view, setView] = useState<View>(DEFAULT_VIEW);
  const [drag, setDrag] = useState<{ index: number; from: Vec3; to: Vec3 } | null>(null);
  type DragState =
    | { kind: "rotate"; startX: number; startY: number; yaw: number; pitch: number }
    | {
        kind: "move";
        index: number;
        startX: number;
        startY: number;
        from: Vec3;
        to: Vec3;
        curFrom: Vec3;
        curTo: Vec3;
        axis?: 0 | 1 | 2;
        positive?: boolean;
      };
  const dragRef = useRef<DragState | null>(null);
  const [images, setImages] = useState<Record<string, HTMLImageElement | null>>({});
  const [urls, setUrls] = useState<Record<string, string>>({});
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cacheRef = useRef<Record<string, HTMLImageElement | null>>({});

  const ownTextures = useMemo(() => (value.textures ?? {}) as Record<string, string>, [value]);
  const elements = value.elements ?? [];
  const sel = selected !== null && selected < elements.length ? selected : null;

  // Modern block models keep their geometry in a parent (`block/stairs`, `block/door_bottom_left`, …):
  // follow the parent chain (pack first, then the vanilla jar) so the preview shows the real shape.
  const [parentGeo, setParentGeo] = useState<ParentGeometry>({ elements: null, inherited: {}, from: null });
  const parentKey = typeof value.parent === "string" ? value.parent : "";
  useEffect(() => {
    let cancelled = false;
    if (!parentKey) {
      setParentGeo({ elements: null, inherited: {}, from: null });
      return;
    }
    (async () => {
      const inherited: Record<string, string> = {};
      let chainElements: ModelElement[] | null = null;
      let from: string | null = null;
      let parent: string | undefined = parentKey;
      let depth = 0;
      while (parent && depth < 16 && !parent.startsWith("builtin/")) {
        depth++;
        const { ns, path } = splitModelRef(parent);
        const rel = `assets/${ns}/models/${path}.json`;
        try {
          const src = await api.readModelSource(packDir, rel);
          const pj = JSON.parse(src.text) as ModelJson;
          for (const [k, v] of Object.entries(pj.textures ?? {})) inherited[k] = v as string;
          if (Array.isArray(pj.elements) && pj.elements.length > 0) {
            chainElements = pj.elements as ModelElement[];
            from = path;
            break;
          }
          parent = typeof pj.parent === "string" ? pj.parent : undefined;
        } catch {
          break;
        }
      }
      if (!cancelled) setParentGeo({ elements: chainElements, inherited, from });
    })();
    return () => {
      cancelled = true;
    };
  }, [packDir, modelRel, parentKey]);

  // merged variables: own definitions win over inherited ones
  const textures = useMemo(() => ({ ...parentGeo.inherited, ...ownTextures }), [parentGeo.inherited, ownTextures]);
  const ownVarCount = Object.keys(ownTextures).length;
  const inheritedEntries = useMemo(
    () => Object.entries(parentGeo.inherited).filter(([k]) => !(k in ownTextures)),
    [parentGeo.inherited, ownTextures],
  );
  // what the canvas renders: own elements (with an in-progress drag applied) when the file has them,
  // otherwise the parent's geometry
  const renderModel = useMemo<ModelJson>(() => {
    const base = elements.length > 0 ? elements : parentGeo.elements ?? [];
    const els =
      drag && elements.length > 0
        ? base.map((e, i) => (i === drag.index ? { ...e, from: drag.from, to: drag.to } : e))
        : base;
    return { ...value, textures, elements: els };
  }, [value, textures, elements, parentGeo.elements, drag]);

  // resolve each texture variable to a PNG (pack first, vanilla second)
  const resolvedRefs = useMemo(() => {
    const out: Record<string, string | null> = {};
    for (const key of Object.keys(textures)) {
      const ref = resolveRef(textures, textures[key]);
      out[key] = ref ? refToRel(ref) : null;
    }
    return out;
  }, [textures]);

  const refsKey = useMemo(() => Object.keys(resolvedRefs).map((k) => `${k}=${resolvedRefs[k] ?? ""}`).join("|"), [resolvedRefs]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const loadedUrls: Record<string, string> = {};
      const keys = Object.keys(resolvedRefs);
      for (const key of keys) {
        const rel = resolvedRefs[key];
        if (!rel) {
          continue;
        }
        let img: HTMLImageElement | null = cacheRef.current[rel] ?? null;
        if (!img) {
          try {
            const d = await api.loadTexture(joinPath(packDir, rel));
            img = await imgFromDataUrl(`data:image/png;base64,${d.b64}`);
          } catch {
            try {
              const b64 = await api.vanillaAssetB64(rel);
              img = await imgFromDataUrl(`data:image/png;base64,${b64}`);
            } catch {
              img = null;
            }
          }
          cacheRef.current[rel] = img;
        }
        if (img) loadedUrls[key] = img.src;
      }
      if (cancelled) return;
      const byVar: Record<string, HTMLImageElement | null> = {};
      for (const key of keys) byVar[key] = resolvedRefs[key] ? cacheRef.current[resolvedRefs[key] as string] ?? null : null;
      // for fallback cubes the face texture may be the ref itself; index both
      for (const key of keys) {
        const ref = resolveRef(textures, textures[key]);
        if (ref && refToRel(ref) === resolvedRefs[key]) byVar[ref] = byVar[key];
      }
      setImages(byVar);
      setUrls(loadedUrls);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refsKey, packDir]);

  // redraw whenever the model (incl. inherited geometry), the loaded images, selection or view changes
  useEffect(() => {
    if (!canvasRef.current) return;
    const rEls = renderModel.elements ?? [];
    const handleEl = elements.length > 0 && sel !== null ? rEls[sel] ?? null : null;
    drawScene(canvasRef.current, renderModel, images, sel, view, handleEl);
  }, [renderModel, images, sel, urls, view]);

  // wheel zoom (non-passive so preventDefault works)
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const f = e.deltaY > 0 ? 0.9 : 1.1;
      setView((v) => ({ ...v, zoom: Math.max(0.4, Math.min(3, v.zoom * f)) }));
    };
    cv.addEventListener("wheel", onWheel, { passive: false });
    return () => cv.removeEventListener("wheel", onWheel);
  }, []);

  // ---- canvas interaction: rotate (empty space), move a cube (hit), Shift = up/down, wheel = zoom ----
  const canvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) * e.currentTarget.width) / (r.width || 1),
      y: ((e.clientY - r.top) * e.currentTarget.height) / (r.height || 1),
    };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const pt = canvasPoint(e);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic events have no capture */
    }
    // a face handle of the selected cube starts a resize drag
    if (sel !== null && elements.length > 0 && elements[sel]) {
      const handle = faceHandlesFor(elements[sel], view).find((h) => Math.hypot(h.x - pt.x, h.y - pt.y) <= 11);
      if (handle) {
        const from = num3(elements[sel].from, [0, 0, 0]);
        const to = num3(elements[sel].to, [16, 16, 16]);
        dragRef.current = {
          kind: "move",
          index: sel,
          startX: pt.x,
          startY: pt.y,
          from,
          to,
          curFrom: from,
          curTo: to,
          axis: handle.axis,
          positive: handle.positive,
        };
        setDrag({ index: sel, from, to });
        return;
      }
    }
    const hit = elements.length > 0 ? hitTestElement(pt.x, pt.y, elements, view) : null;
    if (hit !== null) {
      setSelected(hit);
      const from = num3(elements[hit].from, [0, 0, 0]);
      const to = num3(elements[hit].to, [16, 16, 16]);
      dragRef.current = { kind: "move", index: hit, startX: pt.x, startY: pt.y, from, to, curFrom: from, curTo: to };
      setDrag({ index: hit, from, to });
    } else {
      dragRef.current = { kind: "rotate", startX: pt.x, startY: pt.y, yaw: view.yaw, pitch: view.pitch };
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const pt = canvasPoint(e);
    const dx = pt.x - d.startX;
    const dy = pt.y - d.startY;
    if (d.kind === "rotate") {
      setView((v) => ({
        ...v,
        yaw: d.yaw - dx * 0.4,
        pitch: Math.max(-85, Math.min(85, d.pitch + dy * 0.35)),
      }));
      return;
    }
    const b = viewBasis(view);
    const S = VIEW_S * view.zoom;
    if (d.axis !== undefined) {
      // resize along the handle's axis: project the screen delta onto that axis' screen direction
      const ra = b.right[d.axis];
      const ua = b.up[d.axis];
      const denom = ra * ra + ua * ua;
      const comp = denom > 1e-6 ? (dx * ra + -dy * ua) / (S * denom) : 0;
      const delta = Math.round(comp * 4) / 4;
      const clampR = (v: number) => Math.max(-16, Math.min(32, v));
      const nf: Vec3 = [...d.from];
      const nt: Vec3 = [...d.to];
      if (d.positive) {
        let want = clampR(d.to[d.axis] + delta);
        if (want < nf[d.axis] + 0.25) want = nf[d.axis] + 0.25;
        nt[d.axis] = want;
      } else {
        let want = clampR(d.from[d.axis] + delta);
        if (want > nt[d.axis] - 0.25) want = nt[d.axis] - 0.25;
        nf[d.axis] = want;
      }
      d.curFrom = nf;
      d.curTo = nt;
      setDrag({ index: d.index, from: nf, to: nt });
      return;
    }
    let move: Vec3 = [0, 0, 0];
    if (e.shiftKey) {
      const k = -dy / (b.up[1] * S || 1);
      move = [0, Math.round(k * 4) / 4, 0];
    } else {
      // screen delta (dx, dy) → world delta (a, 0, c) on the ground plane
      const a11 = b.right[0];
      const a12 = b.right[2];
      const b1 = dx / S;
      const a21 = b.up[0];
      const a22 = b.up[2];
      const b2 = -dy / S;
      const det = a11 * a22 - a12 * a21;
      if (Math.abs(det) > 1e-6) {
        const a = (b1 * a22 - a12 * b2) / det;
        const c = (a11 * b2 - b1 * a21) / det;
        move = [Math.round(a * 4) / 4, 0, Math.round(c * 4) / 4];
      }
    }
    const clamp = (v: number) => Math.max(-16, Math.min(32, v));
    const curFrom: Vec3 = [clamp(d.from[0] + move[0]), clamp(d.from[1] + move[1]), clamp(d.from[2] + move[2])];
    const curTo: Vec3 = [clamp(d.to[0] + move[0]), clamp(d.to[1] + move[1]), clamp(d.to[2] + move[2])];
    d.curFrom = curFrom;
    d.curTo = curTo;
    setDrag({ index: d.index, from: curFrom, to: curTo });
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (!d || d.kind !== "move") return;
    setDrag(null);
    const same = d.curFrom.every((v, i) => v === d.from[i]) && d.curTo.every((v, i) => v === d.to[i]);
    if (!same) {
      setElements(
        elements.map((el, i) => (i === d.index ? { ...el, from: d.curFrom, to: d.curTo } : el)),
      );
      setSelected(d.index);
    }
  };

  useEffect(() => {
    setSelected(null);
  }, [modelRel]);

  const update = (patch: Partial<ModelJson>) => onChange({ ...value, ...patch });

  const setTextures = (next: Record<string, string>) => {
    const copy = { ...next };
    update({ textures: copy });
  };

  const renameVar = (oldName: string, newName: string) => {
    if (oldName === newName || !newName || newName in textures) return;
    const next: Record<string, string> = {};
    for (const [k, v] of Object.entries(ownTextures)) next[k === oldName ? newName : k] = v;
    const els = elements.map((el) => {
      const faces = el.faces ? { ...el.faces } : undefined;
      if (faces) {
        for (const fn of FACES) {
          const fc = faces[fn];
          if (fc && fc.texture === `#${oldName}`) faces[fn] = { ...fc, texture: `#${newName}` };
        }
      }
      return { ...el, faces };
    });
    onChange({ ...value, textures: next, ...(elements.length ? { elements: els } : {}) });
  };

  const setVarRef = (key: string, ref: string) => setTextures({ ...ownTextures, [key]: ref });

  const addTextureVar = () => {
    let i = 1;
    while (`texture${i}` in textures) i++;
    setTextures({ ...ownTextures, [`texture${i}`]: "" });
  };

  const removeTextureVar = (key: string) => {
    const next = { ...ownTextures };
    delete next[key];
    update({ textures: next });
  };

  const setElements = (els: ModelElement[]) => update({ elements: els });

  const addCube = () => {
    const def = firstVar(textures, ["all"]) ?? firstVar(textures, ["side", "north", "top", "end", "up"]);
    const faces: Record<string, Face> = {};
    if (def) for (const fn of FACES) faces[fn] = { texture: def };
    const els = [...elements, { from: [0, 0, 0], to: [16, 16, 16], faces } as ModelElement];
    setElements(els);
    setSelected(els.length - 1);
  };

  const duplicateCube = (i: number) => {
    const els = [...elements];
    els.splice(i + 1, 0, JSON.parse(JSON.stringify(elements[i])));
    setElements(els);
    setSelected(i + 1);
  };

  const removeCube = (i: number) => {
    const els = elements.filter((_, idx) => idx !== i);
    setElements(els);
    setSelected(null);
  };

  const patchSelected = (patch: Partial<ModelElement>) => {
    if (sel === null) return;
    const els = elements.map((el, i) => (i === sel ? { ...el, ...patch } : el));
    setElements(els);
  };

  const setVec = (which: "from" | "to", axis: 0 | 1 | 2, n: number) => {
    if (sel === null) return;
    const cur = num3(elements[sel][which], which === "from" ? [0, 0, 0] : [16, 16, 16]);
    const next: Vec3 = [cur[0], cur[1], cur[2]];
    next[axis] = n;
    patchSelected({ [which]: next });
  };

  const setRotation = (patch: Partial<Rotation>) => {
    if (sel === null) return;
    const cur: Rotation = elements[sel].rotation ?? { origin: [8, 8, 8], axis: "y", angle: 0 };
    const next = { ...cur, ...patch };
    const hasAny = (next.angle ?? 0) !== 0 || next.rescale;
    patchSelected({ rotation: hasAny ? next : undefined });
  };

  const setFace = (faceName: FaceName, patch: Partial<Face> | null) => {
    if (sel === null) return;
    const faces = { ...(elements[sel].faces ?? {}) };
    if (patch === null) delete faces[faceName];
    else faces[faceName] = { ...(faces[faceName] ?? {}), ...patch };
    patchSelected({ faces });
  };

  const setFaceUv = (faceName: FaceName, idx: number, n: number) => {
    if (sel === null) return;
    const el = elements[sel];
    const f = num3(el.from, [0, 0, 0]);
    const t = num3(el.to, [16, 16, 16]);
    const cur = elements[sel].faces?.[faceName]?.uv ?? defaultUv(f, t, faceName);
    const next = [cur[0], cur[1], cur[2], cur[3]];
    next[idx] = n;
    setFace(faceName, { uv: next });
  };

  const clearFaceUv = (faceName: FaceName) => {
    if (sel === null) return;
    const faces = { ...(elements[sel].faces ?? {}) };
    const fc = faces[faceName];
    if (!fc) return;
    const copy = { ...fc };
    delete copy.uv;
    faces[faceName] = copy;
    patchSelected({ faces });
  };

  // ---- texture picker (pack + vanilla textures with thumbnails) ----
  const openPicker = async (key: string) => {
    if (pickerFor === key) {
      setPickerFor(null);
      return;
    }
    setPickerFor(key);
    setPickQuery("");
    setPickScope("all");
    setPickCat("all");
    if (pickList) return;
    try {
      const [packTex, van] = await Promise.all([
        api.listTextures(packDir).catch(() => [] as TextureEntry[]),
        api.vanillaAssets("textures/").catch(() => [] as string[]),
      ]);
      const prefix = "assets/minecraft/textures/";
      const packEntries = packTex
        .filter((t) => t.rel.startsWith(prefix) && t.rel.endsWith(".png"))
        .map((t) => ({ ref: t.rel.slice(prefix.length, -4), rel: t.rel, src: "pack" as const }))
        .sort((a, b) => a.ref.localeCompare(b.ref));
      const have = new Set(packEntries.map((e) => e.ref));
      const vanEntries = van
        .filter((f) => f.startsWith(prefix) && f.endsWith(".png"))
        .map((f) => ({ ref: f.slice(prefix.length, -4), rel: f, src: "vanilla" as const }))
        .filter((e) => !have.has(e.ref));
      setPickList([...packEntries, ...vanEntries]);
    } catch {
      setPickList([]);
    }
  };

  const pickFiltered = useMemo(() => {
    if (!pickList) return [];
    const q = pickQuery.trim().toLowerCase();
    return pickList
      .filter(
        (p) =>
          (pickScope === "all" || p.src === pickScope) &&
          (pickCat === "all" || textureCategory(p.rel) === pickCat) &&
          (!q || p.ref.toLowerCase().includes(q)),
      )
      .slice(0, 60);
  }, [pickList, pickQuery, pickScope, pickCat]);

  // categories that actually contain textures (plus the active one), for the picker chips
  const pickCats = useMemo(() => {
    if (!pickList) return [] as { id: string; label: string; n: number }[];
    const counts = new Map<string, number>();
    for (const p of pickList) {
      if (pickScope !== "all" && p.src !== pickScope) continue;
      const c = textureCategory(p.rel);
      counts.set(c, (counts.get(c) ?? 0) + 1);
    }
    return TEXTURE_CATS.filter((c) => c.id === "all" || counts.get(c.id)).map((c) => ({
      id: c.id,
      label: c.label,
      n: c.id === "all" ? pickList.filter((p) => pickScope === "all" || p.src === pickScope).length : (counts.get(c.id) ?? 0),
    }));
  }, [pickList, pickScope]);

  const defaultTex = () => firstVar(textures, ["all", "side", "top", "up"]) ?? (Object.keys(textures)[0] ? `#${Object.keys(textures)[0]}` : null);

  const addPreset = (kind: PresetKind) => {
    const els = [...elements, ...buildPreset(kind, defaultTex())];
    setElements(els);
    setSelected(elements.length);
  };

  const copyParentGeometry = () => {
    if (!parentGeo.elements) return;
    setElements(JSON.parse(JSON.stringify(parentGeo.elements)) as ModelElement[]);
    setSelected(null);
  };

  const applyAllFaces = () => {
    if (sel === null) return;
    const useVar = allFaceVar || defaultTex();
    if (!useVar) return;
    const faces: Record<string, Face> = { ...(elements[sel].faces ?? {}) };
    for (const fn of FACES) faces[fn] = { ...(faces[fn] ?? {}), texture: useVar };
    patchSelected({ faces });
  };

  /** Quick per-face tool: cycle this face through (no texture) → #var1 → #var2 … wrapping round. */
  const cycleFaceTexture = (fn: FaceName) => {
    if (!el) return;
    const cur = el.faces?.[fn]?.texture ?? "";
    const opts = ["", ...varNames.map((v) => `#${v}`)];
    const idx = opts.indexOf(cur);
    const next = opts[(idx + 1) % opts.length];
    setFace(fn, { texture: next || undefined });
  };

  const allFacesOn = () => {
    if (!el) return;
    const useVar = allFaceVar || defaultTex();
    const faces: Record<string, Face> = { ...(el.faces ?? {}) };
    for (const fn of FACES) if (!faces[fn]) faces[fn] = { texture: useVar ?? undefined };
    patchSelected({ faces });
  };

  const allFacesOff = () => {
    if (!el) return;
    patchSelected({ faces: {} });
  };

  const varNames = Object.keys(textures);
  const el = sel !== null ? elements[sel] : null;
  const fromV = el ? num3(el.from, [0, 0, 0]) : [0, 0, 0];
  const toV = el ? num3(el.to, [16, 16, 16]) : [16, 16, 16];
  const rot = el?.rotation;

  return (
    <div className="mv-wrap">
      <div className="mv-preview">
        <div className="preview-stage preview-stage-free mv-stage">
          <canvas
            ref={canvasRef}
            className={`model-canvas pixelated mv-canvas ${drag ? "mv-dragging" : ""}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          />
        </div>
        <div className="mv-view-bar">
          <span className="muted small">
            Drag a cube to move it · drag a face dot to resize · hold Shift to lift · drag empty space to rotate · wheel to
            zoom
          </span>
          <button className="btn btn-ghost btn-sm" onClick={() => setView(DEFAULT_VIEW)} title="Back to the default isometric view">
            <Icon name="refresh" size={13} /> Reset view
          </button>
        </div>
        <div className="muted small mv-hint">
          Isometric preview — updates as you edit and as you drag cubes. The selected cube is outlined in
          amber.{" "}
          {elements.length === 0
            ? parentGeo.elements
              ? `No elements of its own: showing the geometry inherited from ${parentGeo.from} (${parentGeo.elements.length} element(s)) with this model's textures.`
              : "layer0" in textures || (typeof value.parent === "string" && (value.parent.startsWith("builtin/") || value.parent.endsWith("item/generated")))
                ? "Flat item sprite (layer0 texture / builtin/generated): shown as a flat 2D image."
                : "No elements of its own or in its parents: showing a full-cube preview from its textures."
            : ""}
        </div>
      </div>

      <div className="mv-side">
        <div className="mv-section">
          <div className="mv-sec-head">
            <span>
              Textures <span className="muted small">(variables used by faces as #name)</span>
            </span>
            <button className="btn btn-ghost btn-sm" onClick={addTextureVar} title="Add a texture variable">
              <Icon name="plus" size={13} /> Variable
            </button>
          </div>
          {ownVarCount === 0 && inheritedEntries.length === 0 && (
            <div className="empty-inline small">No textures defined in this file (they may come from its parent).</div>
          )}
          {ownVarCount === 0 && inheritedEntries.length > 0 && (
            <div className="empty-inline small">
              This file defines no textures of its own — they are inherited from its parent:
            </div>
          )}
          {varNames.map((key) => (
            <div className="mv-tex-row" key={key}>
              <span className="var-thumb">{urls[key] ? <img src={urls[key]} alt="" className="pixelated" /> : null}</span>
              <input
                className="mv-key"
                defaultValue={key}
                key={`${key}-input`}
                spellCheck={false}
                onBlur={(e) => renameVar(key, e.target.value.trim())}
                title="Variable name"
              />
              <input
                className="mv-ref grow"
                value={textures[key]}
                spellCheck={false}
                placeholder="e.g. block/oak_planks"
                onChange={(e) => setVarRef(key, e.target.value)}
                title="Texture path (without assets/minecraft/textures/ and .png)"
              />
              <button className="icon-btn" onClick={() => void openPicker(key)} title="Pick a texture from a list">
                <Icon name="image" size={14} />
              </button>
              <button className="icon-btn" onClick={() => removeTextureVar(key)} title="Remove variable">
                <Icon name="trash" size={14} />
              </button>
            </div>
          ))}
          {pickerFor && (
            <div className="mv-picker">
              <div className="mv-picker-head">
                <span>
                  Pick a texture for <span className="mono">#{pickerFor}</span>
                </span>
                <button className="icon-btn" onClick={() => setPickerFor(null)} title="Close">
                  <Icon name="close" size={14} />
                </button>
              </div>
              <div className="search-field">
                <Icon name="search" size={14} />
                <input value={pickQuery} onChange={(e) => setPickQuery(e.target.value)} placeholder="Search pack + vanilla textures…" spellCheck={false} autoFocus />
              </div>
              <div className="mv-scope">
                {(["all", "pack", "vanilla"] as const).map((sc) => (
                  <button key={sc} className={`mv-chip ${pickScope === sc ? "active" : ""}`} onClick={() => setPickScope(sc)}>
                    {sc === "all" ? "All" : sc === "pack" ? "Pack" : "Vanilla"}
                  </button>
                ))}
                <span className="muted small">{pickList === null ? "Loading…" : `${pickFiltered.length} shown`}</span>
              </div>
              {pickCats.length > 1 && (
                <div className="mv-scope mv-cat-row">
                  {pickCats.map((c) => (
                    <button
                      key={c.id}
                      className={`mv-chip ${pickCat === c.id ? "active" : ""}`}
                      onClick={() => setPickCat(c.id)}
                      title={`${c.n} texture(s)`}
                    >
                      {c.label} <span className="cat-count">{c.n}</span>
                    </button>
                  ))}
                </div>
              )}
              <div className="mv-picker-list">
                {pickFiltered.map((pk) => (
                  <button
                    key={`${pk.src}:${pk.rel}`}
                    className="mv-pick-row"
                    onClick={() => {
                      setVarRef(pickerFor, pk.ref);
                      setPickerFor(null);
                    }}
                    title={pk.rel}
                  >
                    <TexThumb packDir={packDir} rel={pk.rel} src={pk.src} />
                    <span className="mono small ellipsis">{pk.ref}</span>
                    <span className={`badge ${pk.src === "pack" ? "badge-ok" : "badge-muted"}`}>{pk.src}</span>
                  </button>
                ))}
                {pickList !== null && pickFiltered.length === 0 && <div className="empty-inline small">No textures match.</div>}
              </div>
            </div>
          )}
          {inheritedEntries.length > 0 && ownVarCount > 0 && (
            <div className="muted small mv-inherited">
              Inherited from parent:{" "}
              {inheritedEntries.map(([k, v]) => (
                <span key={k} className="mono">
                  #{k}={v}{" "}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="mv-section">
          <div className="mv-sec-head">
            <span>Elements {elements.length > 0 && <span className="muted small">({selected === null ? "none selected" : `cube ${sel! + 1} of ${elements.length}`})</span>}</span>
            <button className="btn btn-ghost btn-sm" onClick={addCube} title="Add a 16×16×16 cube">
              <Icon name="plus" size={13} /> Cube
            </button>
          </div>
          <div className="mv-presets">
            <span className="muted small">Add part:</span>
            {(
              [
                ["slab_bottom", "Slab ↓"],
                ["slab_top", "Slab ↑"],
                ["stairs", "Stairs"],
                ["door", "Door"],
                ["post", "Post"],
                ["plant", "Plant"],
              ] as [PresetKind, string][]
            ).map(([k, label]) => (
              <button key={k} className="mv-chip" onClick={() => addPreset(k)} title={`Add a ${label.toLowerCase()} shape made of cubes`}>
                {label}
              </button>
            ))}
          </div>
          {elements.length === 0 ? (
            <div className="empty-inline small mv-note-actions">
              <span>
                {parentGeo.elements
                  ? `Geometry is inherited from ${parentGeo.from} (${parentGeo.elements.length} element(s)) — the preview shows it.`
                  : "This model has no geometry of its own (its parents define none either — it may be a flat item sprite). Add a part above to start shaping it."}
              </span>
              {parentGeo.elements && (
                <span className="mv-note-btns">
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={copyParentGeometry}
                    title="Copy the parent's cubes into this file so they can be edited here"
                  >
                    <Icon name="cube" size={13} /> Copy parent shape
                  </button>
                  {onOpenModel && parentGeo.from && (
                    <button
                      className="btn btn-ghost btn-sm"
                      onClick={() => onOpenModel(`${parentGeo.from}.json`)}
                      title={`Open ${parentGeo.from} in the editor`}
                    >
                      <Icon name="external" size={13} /> Open parent
                    </button>
                  )}
                </span>
              )}
            </div>
          ) : (
            <div className="mv-el-list">
              {elements.map((e, i) => {
                const f = num3(e.from, [0, 0, 0]);
                const t = num3(e.to, [16, 16, 16]);
                return (
                  <div key={i} className={`mv-el-row ${sel === i ? "active" : ""}`}>
                    <button className="mv-el-main" onClick={() => setSelected(sel === i ? null : i)} title="Edit this cube">
                      <span className="mono small">
                        {f.map(round).join(", ")} → {t.map(round).join(", ")}
                      </span>
                    </button>
                    <button className="icon-btn" onClick={() => duplicateCube(i)} title="Duplicate cube">
                      <Icon name="plus" size={13} />
                    </button>
                    <button className="icon-btn" onClick={() => removeCube(i)} title="Delete cube">
                      <Icon name="trash" size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {el && (
          <>
            <div className="mv-section">
              <div className="mv-sec-head">
                <span>Cube {sel! + 1} — coordinates (0–16)</span>
              </div>
              <div className="mv-vec-row">
                <span className="mv-label">From</span>
                {[0, 1, 2].map((a) => (
                  <label key={a} className="mv-vec-cell">
                    <span className="muted small">{"XYZ"[a]}</span>
                    <NumInput value={fromV[a]} onChange={(n) => setVec("from", a as 0 | 1 | 2, n)} title={`from ${"XYZ"[a]}`} />
                  </label>
                ))}
              </div>
              <div className="mv-vec-row">
                <span className="mv-label">To</span>
                {[0, 1, 2].map((a) => (
                  <label key={a} className="mv-vec-cell">
                    <span className="muted small">{"XYZ"[a]}</span>
                    <NumInput value={toV[a]} onChange={(n) => setVec("to", a as 0 | 1 | 2, n)} title={`to ${"XYZ"[a]}`} />
                  </label>
                ))}
              </div>
              <div className="mv-vec-row mv-rot-row">
                <span className="mv-label">Rotation</span>
                <select
                  className="mv-select"
                  value={rot?.axis ?? "y"}
                  onChange={(e) => setRotation({ axis: e.target.value, angle: rot?.angle ?? 22.5 })}
                  title="Rotation axis"
                >
                  <option value="x">X</option>
                  <option value="y">Y</option>
                  <option value="z">Z</option>
                </select>
                <NumInput value={rot?.angle ?? 0} step={1} onChange={(n) => setRotation({ angle: n })} title="Angle in degrees" />
                <span className="muted small">deg</span>
                <span className="muted small mv-origin">
                  origin{" "}
                  {[0, 1, 2].map((a) => (
                    <NumInput
                      key={a}
                      value={num3(rot?.origin, [8, 8, 8])[a]}
                      onChange={(n) => {
                        const o = num3(rot?.origin, [8, 8, 8]);
                        const next: Vec3 = [o[0], o[1], o[2]];
                        next[a] = n;
                        setRotation({ origin: next });
                      }}
                      title={`rotation origin ${"XYZ"[a]}`}
                    />
                  ))}
                </span>
              </div>
              <label className="checkbox small">
                <input
                  type="checkbox"
                  checked={el.shade !== false}
                  onChange={(e) => patchSelected({ shade: e.target.checked })}
                />
                <span>Shade (darken faces facing away from light)</span>
              </label>
            </div>

            <div className="mv-section">
              <div className="mv-sec-head">
                <span>Faces</span>
                <span className="muted small">texture · UV (blank = auto)</span>
              </div>
              <div className="mv-face-quick">
                <span className="muted small">Set all 6 faces to</span>
                <select className="mv-select" value={allFaceVar} onChange={(e) => setAllFaceVar(e.target.value)} title="Texture variable">
                  <option value="">(first texture)</option>
                  {varNames.map((v) => (
                    <option key={v} value={`#${v}`}>
                      #{v}
                    </option>
                  ))}
                </select>
                <button className="btn btn-ghost btn-sm" onClick={applyAllFaces} title="Give all six faces this texture">
                  Apply
                </button>
                <button className="btn btn-ghost btn-sm" onClick={allFacesOn} title="Turn every face on">
                  All on
                </button>
                <button className="btn btn-ghost btn-sm" onClick={allFacesOff} title="Turn every face off">
                  All off
                </button>
              </div>
              <div className="mv-face-cycle" title="Quick per-face tool: click a face to cycle its texture variable (off → #var1 → #var2 …)">
                {FACES.map((fn) => {
                  const fc = el.faces?.[fn];
                  const on = Boolean(fc);
                  const short = fn === "north" ? "N" : fn === "south" ? "S" : fn === "east" ? "E" : fn === "west" ? "W" : fn === "up" ? "U" : "D";
                  return (
                    <button
                      key={fn}
                      className={`mv-fbtn ${on ? "on" : ""}`}
                      onClick={() => cycleFaceTexture(fn)}
                      title={`${fn}: ${fc?.texture ? fc.texture : on ? "no texture" : "face off"} — click to cycle`}
                    >
                      <span className="mv-fbtn-name">{short}</span>
                      <span className="mv-fbtn-var">{on ? fc?.texture ?? "—" : "off"}</span>
                    </button>
                  );
                })}
              </div>
              <div className="mv-faces">
                {FACES.map((fn) => {
                  const fc = el.faces?.[fn];
                  const on = Boolean(fc);
                  const f = num3(el.from, [0, 0, 0]);
                  const t = num3(el.to, [16, 16, 16]);
                  const defUv = defaultUv(f, t, fn);
                  const uv = fc?.uv && fc.uv.length === 4 ? fc.uv : null;
                  return (
                    <div className={`mv-face-row ${on ? "" : "off"}`} key={fn}>
                      <label className="checkbox mv-face-on" title="Show this face">
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={(e) =>
                            setFace(
                              fn,
                              e.target.checked
                                ? { texture: firstVar(textures, ["all", "side", "top", "up"]) ?? (varNames[0] ? `#${varNames[0]}` : undefined) }
                                : null,
                            )
                          }
                        />
                        <span className="mono small">{fn}</span>
                      </label>
                      {on && (
                        <>
                          <select
                            className="mv-select mv-face-tex"
                            value={fc?.texture ?? ""}
                            onChange={(e) => setFace(fn, { texture: e.target.value || undefined })}
                            title="Texture variable"
                          >
                            <option value="">(none)</option>
                            {varNames.map((v) => (
                              <option key={v} value={`#${v}`}>
                                #{v}
                              </option>
                            ))}
                          </select>
                          {fc?.texture?.startsWith("#") && urls[fc.texture.slice(1)] && (
                            <span className="var-thumb mv-face-thumb">
                              <img src={urls[fc.texture.slice(1)]} alt="" className="pixelated" />
                            </span>
                          )}
                          {[0, 1, 2, 3].map((i) => (
                            <input
                              key={i}
                              className="mv-num mv-uv"
                              type="number"
                              step={0.5}
                              value={uv ? uv[i] : ""}
                              placeholder={String(round(defUv[i]))}
                              onChange={(e) => {
                                const n = parseFloat(e.target.value);
                                if (!Number.isFinite(n)) return;
                                setFaceUv(fn, i, n);
                              }}
                              title={`UV ${["u1", "v1", "u2", "v2"][i]}`}
                            />
                          ))}
                          {uv && (
                            <button className="icon-btn" onClick={() => clearFaceUv(fn)} title="Reset UV to the cube's own size">
                              <Icon name="refresh" size={12} />
                            </button>
                          )}
                          <select
                            className="mv-select mv-face-cull"
                            value={fc?.cullface ?? ""}
                            onChange={(e) => setFace(fn, { cullface: e.target.value || undefined })}
                            title="Cullface"
                          >
                            <option value="">cull: —</option>
                            {FACES.map((c) => (
                              <option key={c} value={c}>
                                cull: {c}
                              </option>
                            ))}
                          </select>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
