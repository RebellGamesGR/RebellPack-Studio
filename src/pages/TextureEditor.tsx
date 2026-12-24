import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, baseName, emitPackChanged, errText, joinPath, myWindowLabel, type AnimInfo, type TextureEntry } from "../api";
import { Icon } from "../components/Icon";
import { useStudio } from "../store";

type Tool = "pencil" | "eraser" | "fill" | "picker" | "marquee" | "wand" | "line" | "rect" | "ellipse" | "stamp";

const TOOL_LABEL: Record<Tool, string> = {
  pencil: "Pencil",
  eraser: "Eraser",
  fill: "Fill",
  picker: "Pick",
  marquee: "Select",
  wand: "Wand",
  line: "Line",
  rect: "Rect",
  ellipse: "Ellipse",
  stamp: "Stamp",
};
const TOOL_KEYS: Record<Tool, string> = {
  pencil: "B",
  eraser: "E",
  fill: "G",
  picker: "I",
  marquee: "M",
  wand: "W",
  line: "L",
  rect: "R",
  ellipse: "O",
  stamp: "T",
};
const DRAW_TOOLS: Tool[] = ["pencil", "eraser", "fill", "picker"];
const SELECT_TOOLS: Tool[] = ["marquee", "wand"];
const SHAPE_TOOLS: Tool[] = ["line", "rect", "ellipse"];
const STAMP_TOOLS: Tool[] = ["stamp"];

type Adj = { hue: number; sat: number; light: number; bri: number; con: number };
const ADJUST_SLIDERS: [keyof Adj, string, number, number][] = [
  ["hue", "Hue", -180, 180],
  ["sat", "Saturation", -100, 100],
  ["light", "Lightness", -100, 100],
  ["bri", "Brightness", -100, 100],
  ["con", "Contrast", -100, 100],
];

/** A parked (inactive) editor tab: its pixels, undo stack and sidecar state survive switching. */
type TabSnap = {
  entry: TextureEntry;
  pixels: Uint8ClampedArray;
  undo: Uint8ClampedArray[];
  dims: { w: number; h: number };
  dirty: boolean;
  anim: AnimInfo | null;
  animText: string;
  zoom: number;
};

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const v = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.padEnd(6, "0");
  return [parseInt(v.slice(0, 2), 16) || 0, parseInt(v.slice(2, 4), 16) || 0, parseInt(v.slice(4, 6), 16) || 0];
}
function rgbToHex(r: number, g: number, b: number): string {
  return "#" + [r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("");
}
function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
    else if (max === gn) h = ((bn - rn) / d + 2) * 60;
    else h = ((rn - gn) / d + 4) * 60;
  }
  return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let rp = 0, gp = 0, bp = 0;
  if (hp < 1) [rp, gp, bp] = [c, x, 0];
  else if (hp < 2) [rp, gp, bp] = [x, c, 0];
  else if (hp < 3) [rp, gp, bp] = [0, c, x];
  else if (hp < 4) [rp, gp, bp] = [0, x, c];
  else if (hp < 5) [rp, gp, bp] = [x, 0, c];
  else [rp, gp, bp] = [c, 0, x];
  const m = l - c / 2;
  return [Math.round((rp + m) * 255), Math.round((gp + m) * 255), Math.round((bp + m) * 255)];
}

function linePx(x0: number, y0: number, x1: number, y1: number): [number, number][] {
  const out: [number, number][] = [];
  let dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
  let dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    out.push([x0, y0]);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
  return out;
}

function bytesToB64(bytes: Uint8Array): string {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)));
  }
  return btoa(bin);
}
function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image could not be decoded"));
    img.src = url;
  });
}

const DEFAULT_ANIM = `{
  "animation": {
    "frametime": 2,
    "interpolate": false
  }
}
`;

export default function TextureEditor() {
  const { packDir, selectPack, addLog, setStatus, showToast, run, busy, refreshSummary, confirm, pendingTexture, setPendingTexture, config, updateConfig } = useStudio();
  const [textures, setTextures] = useState<TextureEntry[]>([]);
  const [query, setQuery] = useState("");
  const [current, setCurrent] = useState<TextureEntry | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [version, setVersion] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [tool, setTool] = useState<Tool>("pencil");
  const [color, setColor] = useState("#ffffff");
  const [brush, setBrush] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [undoCount, setUndoCount] = useState(0);
  const [swatch, setSwatch] = useState<string | null>(null);
  const [palette, setPalette] = useState<{ hex: string; count: number }[]>([]);
  const [colorText, setColorText] = useState("#ffffff");
  const [hover, setHover] = useState("");

  // selection (rect marquee / magic wand) — maskRef is the canonical selection for the active doc
  const maskRef = useRef<Uint8Array | null>(null);
  const [selBox, setSelBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [selCount, setSelCount] = useState(0);
  const [selVer, setSelVer] = useState(0);
  const [wandTol, setWandTol] = useState(12);
  const [wandGlobal, setWandGlobal] = useState(false);
  const [shapeFill, setShapeFill] = useState(false);
  const [dragBox, setDragBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const dragBoxRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
  const strokeRef = useRef<null | { kind: "marquee" | "shape"; start: [number, number]; base: Uint8ClampedArray | null }>(null);
  const stampCellRef = useRef<string | null>(null);
  const clipRef = useRef<{ w: number; h: number; data: Uint8ClampedArray } | null>(null);
  const [clipCount, setClipCount] = useState(0);

  // adjustments panel
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adj, setAdj] = useState<Adj>({ hue: 0, sat: 0, light: 0, bri: 0, con: 0 });
  const adjBaseRef = useRef<Uint8ClampedArray | null>(null);

  // v4.2 beta.2: symmetry, grid overlay, tiling preview
  const [symX, setSymX] = useState(false);
  const [symY, setSymY] = useState(false);
  const [gridOn, setGridOn] = useState(false);
  const [tileOpen, setTileOpen] = useState(false);
  const tileCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // animation sidecar
  const [anim, setAnim] = useState<AnimInfo | null>(null);
  const [animText, setAnimText] = useState("");
  const [animPlaying, setAnimPlaying] = useState(false);
  const [frameIdx, setFrameIdx] = useState(0);

  // tabs + reference pane
  const [screenArmed, setScreenArmed] = useState(false);
  const screenTimer = useRef<number | null>(null);
  const [tabs, setTabs] = useState<TabSnap[]>([]);
  const [refOpen, setRefOpen] = useState(false);
  const [refRel, setRefRel] = useState("");
  const [refPixels, setRefPixels] = useState<{ w: number; h: number; data: Uint8ClampedArray } | null>(null);

  const dataRef = useRef<Uint8ClampedArray | null>(null);
  const undoRef = useRef<Uint8ClampedArray[]>([]);
  const drawingRef = useRef(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const refCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setTabs([]);
    setRefRel("");
    setRefPixels(null);
    if (!packDir) {
      setTextures([]);
      setCurrent(null);
      dataRef.current = null;
      return;
    }
    api
      .listTextures(packDir)
      .then((list) => setTextures(list))
      .catch(() => setTextures([]));
    setCurrent(null);
    dataRef.current = null;
    setDims(null);
    setDirty(false);
  }, [packDir]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = textures.filter((t) => t.rel.includes("/textures/"));
    return (q ? list.filter((t) => t.rel.toLowerCase().includes(q)) : list).slice(0, 400);
  }, [textures, query]);

  // Another window (pop-out editor) saved a texture: refresh the open doc or parked tab if it has no local edits.
  const liveRef = useRef<{ rel: string; dirty: boolean; packDir: string; tabs: TabSnap[] }>({
    rel: "",
    dirty: false,
    packDir: "",
    tabs: [],
  });
  liveRef.current = { rel: current?.rel ?? "", dirty, packDir, tabs };

  useEffect(() => {
    let un: (() => void) | undefined;
    let cancelled = false;
    listen<{ rel: string; kind: string; from: string }>("pack-changed", (ev) => {
      void (async () => {
        const p = ev.payload;
        if (!p || p.kind !== "texture" || p.from === myWindowLabel()) return;
        const live = liveRef.current;
        if (!live.packDir) return;
        const mine = live.rel === p.rel || live.tabs.some((t) => t.entry.rel === p.rel);
        if (!mine) return;
        if (live.rel === p.rel) {
          if (live.dirty) {
            showToast("This texture changed in another window — your unsaved edits were kept", "info");
            return;
          }
          try {
            const data = await api.loadTexture(joinPath(live.packDir, p.rel));
            const img = await loadImage(`data:image/png;base64,${data.b64}`);
            const off = document.createElement("canvas");
            off.width = img.width;
            off.height = img.height;
            const ctx = off.getContext("2d");
            if (!ctx) return;
            ctx.drawImage(img, 0, 0);
            const id = ctx.getImageData(0, 0, img.width, img.height);
            dataRef.current = new Uint8ClampedArray(id.data);
            undoRef.current = [];
            setUndoCount(0);
            setDims({ w: img.width, h: img.height });
            setVersion((v) => v + 1);
            setStatus(`Reloaded ${p.rel} (saved in another window)`);
            addLog(`Reloaded ${p.rel} (saved in another window)`, "info");
          } catch {
            /* deleted elsewhere */
          }
          return;
        }
        // parked tab
        const parked = live.tabs.find((t) => t.entry.rel === p.rel);
        if (!parked || parked.dirty) return;
        try {
          const data = await api.loadTexture(joinPath(live.packDir, p.rel));
          const img = await loadImage(`data:image/png;base64,${data.b64}`);
          const off = document.createElement("canvas");
          off.width = img.width;
          off.height = img.height;
          const ctx = off.getContext("2d");
          if (!ctx) return;
          ctx.drawImage(img, 0, 0);
          const id = ctx.getImageData(0, 0, img.width, img.height);
          const pixels = new Uint8ClampedArray(id.data);
          const dimsNext = { w: img.width, h: img.height };
          setTabs((prev) =>
            prev.map((t) => (t.entry.rel === p.rel && !t.dirty ? { ...t, pixels, dims: dimsNext, undo: [] } : t)),
          );
          addLog(`Reloaded parked tab ${p.rel} (saved in another window)`, "info");
        } catch {
          /* ignore */
        }
      })();
    })
      .then((fn) => {
        if (cancelled) fn();
        else un = fn;
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      un?.();
    };
  }, [addLog, showToast]);

  useEffect(() => {
    return () => {
      if (screenTimer.current) window.clearTimeout(screenTimer.current);
    };
  }, []);

  const redraw = useCallback(() => {
    const cv = canvasRef.current;
    const d = dataRef.current;
    if (!cv || !d || !dims) return;
    if (cv.width !== dims.w || cv.height !== dims.h) {
      cv.width = dims.w;
      cv.height = dims.h;
    }
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const img = new ImageData(new Uint8ClampedArray(d), dims.w, dims.h);
    ctx.putImageData(img, 0, 0);
  }, [dims]);

  useEffect(() => {
    redraw();
  }, [redraw, version]);

  const computePalette = useCallback(() => {
    const d = dataRef.current;
    if (!d) return;
    const counts = new Map<string, number>();
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      const hex = rgbToHex(d[i], d[i + 1], d[i + 2]);
      counts.set(hex, (counts.get(hex) ?? 0) + 1);
    }
    const list = Array.from(counts.entries())
      .map(([hex, count]) => ({ hex, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 48);
    setPalette(list);
  }, []);

  useEffect(() => {
    computePalette();
  }, [computePalette, version, dims]);

  const snapshotActive = (): TabSnap | null => {
    if (!current || !dataRef.current || !dims) return null;
    return { entry: current, pixels: dataRef.current, undo: [...undoRef.current], dims, dirty, anim, animText, zoom };
  };

  const restoreTab = (t: TabSnap) => {
    maskRef.current = null;
    setSelBox(null);
    setSelCount(0);
    setSelVer((v) => v + 1);
    setAdjustOpen(false);
    adjBaseRef.current = null;
    dataRef.current = t.pixels;
    undoRef.current = [...t.undo];
    setUndoCount(t.undo.length);
    setDims(t.dims);
    setCurrent(t.entry);
    setDirty(t.dirty);
    setAnim(t.anim);
    setAnimText(t.animText);
    setZoom(t.zoom);
    setSwatch(null);
    setAnimPlaying(false);
    setFrameIdx(0);
    setError(null);
    setVersion((v) => v + 1);
    setStatus(`Editing ${t.entry.rel}`);
  };

  const clearActive = () => {
    maskRef.current = null;
    setSelBox(null);
    setSelCount(0);
    setSelVer((v) => v + 1);
    setAdjustOpen(false);
    adjBaseRef.current = null;
    dataRef.current = null;
    undoRef.current = [];
    setUndoCount(0);
    setCurrent(null);
    setDims(null);
    setDirty(false);
    setAnim(null);
    setAnimText("");
    setSwatch(null);
    setVersion((v) => v + 1);
  };

  // Opening a texture keeps the current one open as a tab (unsaved edits included) — nothing is discarded.
  const openTexture = async (t: TextureEntry) => {
    if (!packDir) return;
    if (current?.rel === t.rel) return;
    const snap = snapshotActive();
    const parked = tabs.find((x) => x.entry.rel === t.rel);
    if (parked) {
      const others = tabs.filter((x) => x.entry.rel !== t.rel);
      setTabs(snap ? [snap, ...others] : others);
      restoreTab(parked);
      return;
    }
    const previousTabs = tabs;
    setTabs(snap ? [snap, ...tabs] : tabs);
    setError(null);
    setAnimPlaying(false);
    setFrameIdx(0);
    try {
      const data = await api.loadTexture(t.path);
      const img = await loadImage(`data:image/png;base64,${data.b64}`);
      const off = document.createElement("canvas");
      off.width = img.width;
      off.height = img.height;
      const ctx = off.getContext("2d");
      if (!ctx) throw new Error("Canvas is not available");
      ctx.drawImage(img, 0, 0);
      const id = ctx.getImageData(0, 0, img.width, img.height);
      dataRef.current = new Uint8ClampedArray(id.data);
      undoRef.current = [];
      setUndoCount(0);
      maskRef.current = null;
      setSelBox(null);
      setSelCount(0);
      setSelVer((v) => v + 1);
      setAdjustOpen(false);
      adjBaseRef.current = null;
      setDims({ w: img.width, h: img.height });
      setZoom(Math.max(1, Math.min(16, Math.floor(420 / Math.max(img.width, img.height)))));
      setCurrent(t);
      setDirty(false);
      setSwatch(null);
      setVersion((v) => v + 1);
      const a = await api.readAnimation(t.path).catch(() => null);
      setAnim(a);
      setAnimText(a?.raw ?? "");
      addLog(`Opened ${t.rel} (${img.width}×${img.height})`, "cmd");
      setStatus(`Editing ${t.rel}`);
    } catch (e) {
      setTabs(previousTabs);
      setError(errText(e));
      showToast(errText(e), "error");
    }
  };

  const closeActiveTab = async () => {
    if (!current) return;
    if (dirty) {
      const ok = await confirm({
        title: "Close unsaved texture?",
        message: `${baseName(current.rel)} has unsaved pixel edits. Close the tab and lose them?`,
        confirmLabel: "Close without saving",
        danger: true,
      });
      if (!ok) return;
    }
    const closed = current.rel;
    if (tabs.length > 0) {
      const [next, ...rest] = tabs;
      setTabs(rest);
      restoreTab(next);
    } else {
      clearActive();
      setStatus("No texture open");
    }
    addLog(`Closed ${closed}`, "info");
  };

  const closeOtherTab = async (snap: TabSnap) => {
    if (snap.dirty) {
      const ok = await confirm({
        title: "Close unsaved texture?",
        message: `${baseName(snap.entry.rel)} has unsaved pixel edits. Close the tab and lose them?`,
        confirmLabel: "Close without saving",
        danger: true,
      });
      if (!ok) return;
    }
    setTabs((prev) => prev.filter((x) => x.entry.rel !== snap.entry.rel));
    addLog(`Closed ${snap.entry.rel}`, "info");
  };

  // ---- reference pane: show a second texture beside the canvas and pick colours from it ----
  const loadReference = async (rel: string) => {
    setRefRel(rel);
    if (!rel || !packDir) {
      setRefPixels(null);
      return;
    }
    // open tabs (including unsaved pixels) are used when the reference is one of them
    if (current && current.rel === rel && dataRef.current && dims) {
      setRefPixels({ w: dims.w, h: dims.h, data: new Uint8ClampedArray(dataRef.current) });
      return;
    }
    const parked = tabs.find((t) => t.entry.rel === rel);
    if (parked) {
      setRefPixels({ w: parked.dims.w, h: parked.dims.h, data: new Uint8ClampedArray(parked.pixels) });
      return;
    }
    try {
      const data = await api.loadTexture(joinPath(packDir, rel));
      const img = await loadImage(`data:image/png;base64,${data.b64}`);
      const off = document.createElement("canvas");
      off.width = img.width;
      off.height = img.height;
      const ctx = off.getContext("2d");
      if (!ctx) throw new Error("Canvas is not available");
      ctx.drawImage(img, 0, 0);
      const id = ctx.getImageData(0, 0, img.width, img.height);
      setRefPixels({ w: img.width, h: img.height, data: new Uint8ClampedArray(id.data) });
    } catch (e) {
      setRefPixels(null);
      showToast(errText(e), "error");
    }
  };

  useEffect(() => {
    const cv = refCanvasRef.current;
    if (!cv || !refPixels) return;
    if (cv.width !== refPixels.w || cv.height !== refPixels.h) {
      cv.width = refPixels.w;
      cv.height = refPixels.h;
    }
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.putImageData(new ImageData(new Uint8ClampedArray(refPixels.data), refPixels.w, refPixels.h), 0, 0);
  }, [refPixels, refOpen]);

  const pickFromRef = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!refPixels) return;
    const cv = refCanvasRef.current;
    if (!cv) return;
    const rect = cv.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * refPixels.w);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * refPixels.h);
    if (x < 0 || y < 0 || x >= refPixels.w || y >= refPixels.h) return;
    const i = (y * refPixels.w + x) * 4;
    const hex = rgbToHex(refPixels.data[i], refPixels.data[i + 1], refPixels.data[i + 2]);
    setColor(hex);
    setSwatch(hex);
    rememberColor(hex);
    setStatus(`Picked ${hex} from the reference${refPixels.data[i + 3] < 255 ? " (semi-transparent pixel)" : ""}`);
  };

  // ---- confirm bridge removed: `confirm` comes straight from the studio context ----

  // a texture picked in the Texture Browser ("Paint in editor") opens here automatically
  useEffect(() => {
    if (!pendingTexture || textures.length === 0) return;
    const entry = textures.find((t) => t.rel === pendingTexture);
    setPendingTexture(null);
    if (entry) {
      setQuery("");
      void openTexture(entry);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingTexture, textures]);

  const pushUndo = () => {
    const d = dataRef.current;
    if (!d) return;
    undoRef.current.push(new Uint8ClampedArray(d));
    if (undoRef.current.length > 30) undoRef.current.shift();
    setUndoCount(undoRef.current.length);
  };

  const undo = () => {
    const prev = undoRef.current.pop();
    if (!prev) return;
    dataRef.current = prev;
    setUndoCount(undoRef.current.length);
    setDirty(true);
    setVersion((v) => v + 1);
  };

  // ---- recent colours (persisted in config.recent_colors) ----
  const rememberColor = useCallback(
    (hex: string) => {
      const h = hex.toLowerCase();
      if (!/^#[0-9a-f]{6}$/.test(h)) return;
      const cur = config?.recent_colors ?? [];
      if (cur[0] === h) return;
      updateConfig({ recent_colors: [h, ...cur.filter((c) => c !== h)].slice(0, 24) });
    },
    [config, updateConfig],
  );

  useEffect(() => {
    setColorText(color);
  }, [color]);

  // ---- selection (rect marquee + magic wand) ----
  const applyMask = (m: Uint8Array | null) => {
    maskRef.current = m;
    if (!m || !dims) {
      setSelBox(null);
      setSelCount(0);
    } else {
      let x0 = dims.w, y0 = dims.h, x1 = -1, y1 = -1, count = 0;
      for (let y = 0; y < dims.h; y++) {
        const row = y * dims.w;
        for (let x = 0; x < dims.w; x++) {
          if (m[row + x]) {
            count++;
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        }
      }
      setSelCount(count);
      setSelBox(count > 0 ? { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 } : null);
    }
    setSelVer((v) => v + 1);
  };

  const clearMask = () => applyMask(null);

  const inMask = (x: number, y: number) => {
    const m = maskRef.current;
    return !m || (dims ? m[y * dims.w + x] === 1 : false);
  };

  const selectAll = () => {
    if (!dims) return;
    const m = new Uint8Array(dims.w * dims.h);
    m.fill(1);
    applyMask(m);
    setStatus(`Selected all ${dims.w * dims.h} pixels`);
  };

  const wandSelect = (sx: number, sy: number, add: boolean) => {
    const d = dataRef.current;
    if (!d || !dims) return;
    const { w, h } = dims;
    const i0 = (sy * w + sx) * 4;
    const tr = d[i0], tg = d[i0 + 1], tb = d[i0 + 2], ta = d[i0 + 3];
    const thr = Math.round((wandTol / 100) * 255);
    const match = (i: number) =>
      Math.abs(d[i] - tr) <= thr &&
      Math.abs(d[i + 1] - tg) <= thr &&
      Math.abs(d[i + 2] - tb) <= thr &&
      Math.abs(d[i + 3] - ta) <= thr;
    const m = add && maskRef.current ? new Uint8Array(maskRef.current) : new Uint8Array(w * h);
    let count = 0;
    if (wandGlobal) {
      for (let p = 0; p < w * h; p++) {
        if (match(p * 4)) {
          if (!m[p]) count++;
          m[p] = 1;
        }
      }
    } else {
      const seen = new Uint8Array(w * h);
      const stack: number[] = [sy * w + sx];
      seen[sy * w + sx] = 1;
      while (stack.length) {
        const p = stack.pop() as number;
        if (!match(p * 4)) continue;
        if (!m[p]) count++;
        m[p] = 1;
        const x = p % w;
        const y = (p - x) / w;
        if (x > 0 && !seen[p - 1]) { seen[p - 1] = 1; stack.push(p - 1); }
        if (x < w - 1 && !seen[p + 1]) { seen[p + 1] = 1; stack.push(p + 1); }
        if (y > 0 && !seen[p - w]) { seen[p - w] = 1; stack.push(p - w); }
        if (y < h - 1 && !seen[p + w]) { seen[p + w] = 1; stack.push(p + w); }
      }
    }
    applyMask(m);
    setStatus(`Magic wand: ${count} pixel(s) selected (tolerance ${wandTol}%)`);
  };

  const copySelection = (): boolean => {
    const d = dataRef.current;
    if (!d || !dims || !maskRef.current || !selBox) {
      showToast("Select an area first — use the Select or Wand tool", "info");
      return false;
    }
    const m = maskRef.current;
    const out = new Uint8ClampedArray(selBox.w * selBox.h * 4);
    for (let y = 0; y < selBox.h; y++) {
      for (let x = 0; x < selBox.w; x++) {
        const sx = selBox.x + x;
        const sy = selBox.y + y;
        if (sx < 0 || sy < 0 || sx >= dims.w || sy >= dims.h) continue;
        if (!m[sy * dims.w + sx]) continue;
        const si = (sy * dims.w + sx) * 4;
        const di = (y * selBox.w + x) * 4;
        out[di] = d[si];
        out[di + 1] = d[si + 1];
        out[di + 2] = d[si + 2];
        out[di + 3] = d[si + 3];
      }
    }
    clipRef.current = { w: selBox.w, h: selBox.h, data: out };
    setClipCount(selBox.w * selBox.h);
    return true;
  };

  const copySel = () => {
    if (copySelection() && selBox) setStatus(`Copied selection (${selBox.w}×${selBox.h}) — use Paste to stamp it`);
  };

  const cutSel = () => {
    const d = dataRef.current;
    if (!d || !dims || !copySelection()) return;
    pushUndo();
    const m = maskRef.current as Uint8Array;
    for (let p = 0; p < d.length / 4; p++) {
      if (m[p]) {
        const i = p * 4;
        d[i] = 0;
        d[i + 1] = 0;
        d[i + 2] = 0;
        d[i + 3] = 0;
      }
    }
    setDirty(true);
    setVersion((v) => v + 1);
    setStatus("Cut selection to the internal clipboard");
  };

  const pasteClip = () => {
    const d = dataRef.current;
    const clip = clipRef.current;
    if (!d || !dims || !clip) return;
    pushUndo();
    const ax = selBox ? selBox.x : 0;
    const ay = selBox ? selBox.y : 0;
    for (let y = 0; y < clip.h; y++) {
      for (let x = 0; x < clip.w; x++) {
        const tx = ax + x;
        const ty = ay + y;
        if (tx < 0 || ty < 0 || tx >= dims.w || ty >= dims.h) continue;
        const si = (y * clip.w + x) * 4;
        if (clip.data[si + 3] === 0) continue;
        const di = (ty * dims.w + tx) * 4;
        d[di] = clip.data[si];
        d[di + 1] = clip.data[si + 1];
        d[di + 2] = clip.data[si + 2];
        d[di + 3] = clip.data[si + 3];
      }
    }
    setDirty(true);
    setVersion((v) => v + 1);
    setStatus(`Pasted ${clip.w}×${clip.h} at ${ax}, ${ay}`);
  };

  // ---- clone / stamp: place the copied selection centred on the clicked pixel (drag repeats) ----
  const stampAt = (sx: number, sy: number) => {
    const d = dataRef.current;
    const clip = clipRef.current;
    if (!d || !dims || !clip) return;
    const ox = sx - (clip.w >> 1);
    const oy = sy - (clip.h >> 1);
    for (let y = 0; y < clip.h; y++) {
      for (let x = 0; x < clip.w; x++) {
        const tx = ox + x;
        const ty = oy + y;
        if (tx < 0 || ty < 0 || tx >= dims.w || ty >= dims.h) continue;
        // Stamping is a clone-brush: it ignores the selection mask (the selection is the *source*
        // that was copied), so the copied patch can be placed anywhere on the texture.
        const si = (y * clip.w + x) * 4;
        if (clip.data[si + 3] === 0) continue;
        const di = (ty * dims.w + tx) * 4;
        d[di] = clip.data[si];
        d[di + 1] = clip.data[si + 1];
        d[di + 2] = clip.data[si + 2];
        d[di + 3] = clip.data[si + 3];
      }
    }
  };

  // ---- pixel primitives (selection-aware) ----
  const setPixel = (x: number, y: number, rgba: [number, number, number, number]) => {
    const d = dataRef.current;
    if (!d || !dims) return;
    const r = Math.max(0, brush >>> 1);
    const put = (px: number, py: number) => {
      if (px < 0 || py < 0 || px >= dims.w || py >= dims.h) return;
      if (!inMask(px, py)) return;
      const i = (py * dims.w + px) * 4;
      d[i] = rgba[0];
      d[i + 1] = rgba[1];
      d[i + 2] = rgba[2];
      d[i + 3] = rgba[3];
    };
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const px = x + dx;
        const py = y + dy;
        put(px, py);
        if (symX) put(dims.w - 1 - px, py);
        if (symY) put(px, dims.h - 1 - py);
        if (symX && symY) put(dims.w - 1 - px, dims.h - 1 - py);
      }
    }
  };

  const pixelAt = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] | null => {
    const cv = canvasRef.current;
    if (!cv || !dims) return null;
    const rect = cv.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * dims.w);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * dims.h);
    if (x < 0 || y < 0 || x >= dims.w || y >= dims.h) return null;
    return [x, y];
  };

  const floodFill = (sx: number, sy: number, rgb: [number, number, number]) => {
    const d = dataRef.current;
    if (!d || !dims) return;
    if (maskRef.current && !inMask(sx, sy)) return;
    const i0 = (sy * dims.w + sx) * 4;
    const target: [number, number, number, number] = [d[i0], d[i0 + 1], d[i0 + 2], d[i0 + 3]];
    if (target[0] === rgb[0] && target[1] === rgb[1] && target[2] === rgb[2] && target[3] === 255) return;
    const fits = (i: number) => d[i] === target[0] && d[i + 1] === target[1] && d[i + 2] === target[2] && d[i + 3] === target[3];
    const stack: [number, number][] = [[sx, sy]];
    while (stack.length) {
      const [x, y] = stack.pop() as [number, number];
      if (x < 0 || y < 0 || x >= dims.w || y >= dims.h) continue;
      if (!inMask(x, y)) continue;
      const i = (y * dims.w + x) * 4;
      if (!fits(i)) continue;
      d[i] = rgb[0];
      d[i + 1] = rgb[1];
      d[i + 2] = rgb[2];
      d[i + 3] = 255;
      stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
  };

  const applyAt = (x: number, y: number) => {
    const d = dataRef.current;
    if (!d || !dims) return;
    if (tool === "picker") {
      const i = (y * dims.w + x) * 4;
      const hex = rgbToHex(d[i], d[i + 1], d[i + 2]);
      setColor(hex);
      setSwatch(hex);
      rememberColor(hex);
      return;
    }
    if (tool === "fill") {
      const rgb = hexToRgb(color);
      floodFill(x, y, rgb);
      if (dims) {
        if (symX) floodFill(dims.w - 1 - x, y, rgb);
        if (symY) floodFill(x, dims.h - 1 - y, rgb);
        if (symX && symY) floodFill(dims.w - 1 - x, dims.h - 1 - y, rgb);
      }
    } else {
      if (!inMask(x, y)) return;
      const rgb = hexToRgb(color);
      setPixel(x, y, tool === "eraser" ? [0, 0, 0, 0] : [rgb[0], rgb[1], rgb[2], 255]);
    }
    setVersion((v) => v + 1);
  };

  // ---- shapes (line / rectangle / ellipse), drawn from the pointer-down anchor ----
  const drawShape = (x0: number, y0: number, x1: number, y1: number) => {
    const rgb = hexToRgb(color);
    const rgba: [number, number, number, number] = [rgb[0], rgb[1], rgb[2], 255];
    if (tool === "line") {
      for (const [x, y] of linePx(x0, y0, x1, y1)) setPixel(x, y, rgba);
      return;
    }
    const ax = Math.min(x0, x1), ay = Math.min(y0, y1), bx = Math.max(x0, x1), by = Math.max(y0, y1);
    if (tool === "rect") {
      if (shapeFill) {
        for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) setPixel(x, y, rgba);
      } else {
        for (let x = ax; x <= bx; x++) {
          setPixel(x, ay, rgba);
          setPixel(x, by, rgba);
        }
        for (let y = ay; y <= by; y++) {
          setPixel(ax, y, rgba);
          setPixel(bx, y, rgba);
        }
      }
      return;
    }
    const cx = (ax + bx) / 2, cy = (ay + by) / 2;
    const rx = Math.max(0.5, (bx - ax) / 2), ry = Math.max(0.5, (by - ay) / 2);
    const inside = (x: number, y: number) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
    for (let y = ay; y <= by; y++) {
      for (let x = ax; x <= bx; x++) {
        if (!inside(x, y)) continue;
        if (shapeFill) setPixel(x, y, rgba);
        else if (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1)) setPixel(x, y, rgba);
      }
    }
  };

  // ---- adjustments (hue / saturation / lightness / brightness / contrast) ----
  const applyAdjustments = (a: Adj, base: Uint8ClampedArray) => {
    const d = dataRef.current;
    if (!d || !dims) return;
    const m = maskRef.current;
    const out = new Uint8ClampedArray(base);
    const total = dims.w * dims.h;
    const bf = a.bri * 2.55;
    const cf = (100 + a.con) / 100;
    for (let p = 0; p < total; p++) {
      if (m && !m[p]) continue;
      const i = p * 4;
      if (base[i + 3] === 0) continue;
      const r = (base[i] + bf - 128) * cf + 128;
      const g = (base[i + 1] + bf - 128) * cf + 128;
      const b = (base[i + 2] + bf - 128) * cf + 128;
      let [hh, ss, ll] = rgbToHsl(r, g, b);
      hh = (hh + a.hue + 360) % 360;
      ss = Math.min(1, Math.max(0, ss * (1 + a.sat / 100)));
      ll = Math.min(1, Math.max(0, ll + (a.light / 100) * 0.5));
      const [nr, ng, nb] = hslToRgb(hh, ss, ll);
      out[i] = nr;
      out[i + 1] = ng;
      out[i + 2] = nb;
    }
    dataRef.current = out;
    setVersion((v) => v + 1);
  };

  const openAdjust = () => {
    const d = dataRef.current;
    if (!d) return;
    adjBaseRef.current = new Uint8ClampedArray(d);
    setAdj({ hue: 0, sat: 0, light: 0, bri: 0, con: 0 });
    setAdjustOpen(true);
  };
  const previewAdjust = (next: Adj) => {
    setAdj(next);
    if (adjBaseRef.current) applyAdjustments(next, adjBaseRef.current);
  };
  const applyAdjust = () => {
    const base = adjBaseRef.current;
    if (!base) return;
    undoRef.current.push(base);
    if (undoRef.current.length > 30) undoRef.current.shift();
    setUndoCount(undoRef.current.length);
    adjBaseRef.current = null;
    setDirty(true);
    setAdjustOpen(false);
    addLog(
      `Adjusted ${selCount > 0 ? "the selection" : "the whole texture"} — hue ${adj.hue}, saturation ${adj.sat}, lightness ${adj.light}, brightness ${adj.bri}, contrast ${adj.con}`,
      "ok",
    );
    setStatus("Adjustments applied");
  };
  const cancelAdjust = () => {
    if (adjBaseRef.current) {
      dataRef.current = adjBaseRef.current;
      setVersion((v) => v + 1);
    }
    adjBaseRef.current = null;
    setAdjustOpen(false);
    setStatus("Adjustments cancelled");
  };

  const quickOp = (kind: "invert" | "desaturate" | "grayscale") => {
    const d = dataRef.current;
    if (!d || !dims) return;
    pushUndo();
    const m = maskRef.current;
    const total = dims.w * dims.h;
    for (let p = 0; p < total; p++) {
      if (m && !m[p]) continue;
      const i = p * 4;
      if (d[i + 3] === 0) continue;
      const r = d[i], g = d[i + 1], b = d[i + 2];
      if (kind === "invert") {
        d[i] = 255 - r;
        d[i + 1] = 255 - g;
        d[i + 2] = 255 - b;
      } else if (kind === "desaturate") {
        const [hh, , ll] = rgbToHsl(r, g, b);
        const [nr, ng, nb] = hslToRgb(hh, 0, ll);
        d[i] = nr;
        d[i + 1] = ng;
        d[i + 2] = nb;
      } else {
        const y = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
        d[i] = y;
        d[i + 1] = y;
        d[i + 2] = y;
      }
    }
    setDirty(true);
    setVersion((v) => v + 1);
    setStatus(kind === "invert" ? "Colours inverted" : kind === "desaturate" ? "Desaturated" : "Converted to grayscale");
  };

  // ---- dither: 50% checkerboard of the current colour over the selection / whole texture ----
  const applyDither = () => {
    const d = dataRef.current;
    if (!d || !dims) return;
    const [r, g, b] = hexToRgb(color);
    const m = maskRef.current;
    const { w, h } = dims;
    const targets: number[] = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (((x + y) & 1) !== 0) continue;
        const p = y * w + x;
        if (m && !m[p]) continue;
        targets.push(p);
      }
    }
    if (!targets.length) {
      setStatus("Nothing to dither — select a larger area or clear the selection");
      return;
    }
    pushUndo();
    for (const p of targets) {
      const i = p * 4;
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
      d[i + 3] = 255;
    }
    setDirty(true);
    setVersion((v) => v + 1);
    setStatus(`Dither: ${targets.length} pixel(s) painted in ${color}`);
  };

  // ---- outline: 1-pixel border in the current colour around every opaque pixel ----
  const outlinePixels = () => {
    const d = dataRef.current;
    if (!d || !dims) return;
    const [r, g, b] = hexToRgb(color);
    const m = maskRef.current;
    const { w, h } = dims;
    const solid = new Uint8Array(w * h);
    for (let p = 0; p < w * h; p++) if (d[p * 4 + 3] > 0) solid[p] = 1;
    const targets: number[] = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        if (solid[p]) continue;
        if (m && !m[p]) continue;
        const touches =
          (x > 0 && solid[p - 1]) || (x < w - 1 && solid[p + 1]) || (y > 0 && solid[p - w]) || (y < h - 1 && solid[p + w]);
        if (touches) targets.push(p);
      }
    }
    if (!targets.length) {
      setStatus("Nothing to outline — no transparent pixel touches an opaque one");
      return;
    }
    pushUndo();
    for (const p of targets) {
      const i = p * 4;
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
      d[i + 3] = 255;
    }
    setDirty(true);
    setVersion((v) => v + 1);
    setStatus(`Outline added: ${targets.length} pixel(s) in ${color}`);
  };

  const eraseSelection = () => {
    const d = dataRef.current;
    const m = maskRef.current;
    if (!d || !m) return;
    pushUndo();
    for (let p = 0; p < d.length / 4; p++) {
      if (m[p]) {
        const i = p * 4;
        d[i] = 0;
        d[i + 1] = 0;
        d[i + 2] = 0;
        d[i + 3] = 0;
      }
    }
    setDirty(true);
    setVersion((v) => v + 1);
    setStatus(`Cleared ${selCount} selected pixel(s)`);
  };

  // ---- animation builder helpers (mutate the .mcmeta JSON text, saved with Save .mcmeta) ----
  const patchAnimObj = (fn: (a: Record<string, unknown>) => void) => {
    let obj: Record<string, unknown> = {};
    try {
      const parsed = JSON.parse(animText.trim() || "{}");
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) obj = { ...(parsed as Record<string, unknown>) };
    } catch {
      obj = {};
    }
    const prevA =
      obj.animation && typeof obj.animation === "object" && !Array.isArray(obj.animation)
        ? (obj.animation as Record<string, unknown>)
        : {};
    const a: Record<string, unknown> = { ...prevA };
    fn(a);
    obj.animation = a;
    setAnimText(JSON.stringify(obj, null, 2) + "\n");
    setFrameIdx(0);
  };

  const writeFrames = (list: { index: number; time: number | null }[]) => {
    patchAnimObj((a) => {
      a.frames = list.map((f) => (f.time != null ? { index: f.index, time: f.time } : f.index));
    });
  };

  // ---- pointer handling (paint, select, wand, shapes, hover readout) ----
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!current) return;
    const p = pixelAt(e);
    if (!p) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (tool === "marquee") {
      strokeRef.current = { kind: "marquee", start: p, base: null };
      dragBoxRef.current = { x: p[0], y: p[1], w: 1, h: 1 };
      setDragBox(dragBoxRef.current);
      return;
    }
    if (tool === "wand") {
      wandSelect(p[0], p[1], e.shiftKey);
      return;
    }
    if (tool === "picker") {
      applyAt(p[0], p[1]);
      return;
    }
    if (tool === "stamp") {
      if (!clipRef.current) {
        showToast("Copy a selection first (Copy or Ctrl+C) — then Stamp places it where you click", "info");
        return;
      }
      pushUndo();
      drawingRef.current = true;
      stampCellRef.current = null;
      setDirty(true);
      stampCellRef.current = `${p[0]},${p[1]}`;
      stampAt(p[0], p[1]);
      setVersion((v) => v + 1);
      setStatus(`Stamped ${clipRef.current.w}×${clipRef.current.h} at ${p[0]}, ${p[1]}`);
      return;
    }
    pushUndo();
    if (tool === "line" || tool === "rect" || tool === "ellipse") {
      const base = dataRef.current ? new Uint8ClampedArray(dataRef.current) : null;
      strokeRef.current = { kind: "shape", start: p, base };
      drawingRef.current = true;
      drawShape(p[0], p[1], p[0], p[1]);
      setDirty(true);
      setVersion((v) => v + 1);
      return;
    }
    drawingRef.current = true;
    setDirty(true);
    applyAt(p[0], p[1]);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!current || !dims) return;
    const p = pixelAt(e);
    if (p) {
      const d = dataRef.current;
      if (d) {
        const i = (p[1] * dims.w + p[0]) * 4;
        setHover(`${p[0]}, ${p[1]} · ${rgbToHex(d[i], d[i + 1], d[i + 2])} · rgba(${d[i]}, ${d[i + 1]}, ${d[i + 2]}, ${d[i + 3]})`);
      }
    }
    const st = strokeRef.current;
    if (st) {
      if (st.kind === "marquee") {
        if (!p) return;
        const x0 = Math.min(st.start[0], p[0]), y0 = Math.min(st.start[1], p[1]);
        const x1 = Math.max(st.start[0], p[0]), y1 = Math.max(st.start[1], p[1]);
        dragBoxRef.current = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
        setDragBox(dragBoxRef.current);
        return;
      }
      if (st.kind === "shape") {
        if (!p || !st.base) return;
        dataRef.current = new Uint8ClampedArray(st.base);
        drawShape(st.start[0], st.start[1], p[0], p[1]);
        setVersion((v) => v + 1);
        return;
      }
    }
    if (!drawingRef.current || !p) return;
    if (tool === "stamp") {
      const cell = `${p[0]},${p[1]}`;
      if (stampCellRef.current === cell) return;
      stampCellRef.current = cell;
      stampAt(p[0], p[1]);
      setVersion((v) => v + 1);
      return;
    }
    applyAt(p[0], p[1]);
  };

  const onPointerUp = () => {
    const st = strokeRef.current;
    if (st && st.kind === "marquee") {
      const box = dragBoxRef.current;
      if (box && dims) {
        const m = new Uint8Array(dims.w * dims.h);
        for (let y = box.y; y < box.y + box.h; y++) {
          for (let x = box.x; x < box.x + box.w; x++) {
            if (x >= 0 && y >= 0 && x < dims.w && y < dims.h) m[y * dims.w + x] = 1;
          }
        }
        applyMask(m);
        setStatus(`Selected ${box.w}×${box.h} area`);
      }
      dragBoxRef.current = null;
      setDragBox(null);
    }
    strokeRef.current = null;
    drawingRef.current = false;
    stampCellRef.current = null;
  };

  // dashed black/white selection outline (marching ants) + live marquee preview
  useEffect(() => {
    const cv = overlayCanvasRef.current;
    if (!cv || !dims) return;
    if (cv.width !== dims.w || cv.height !== dims.h) {
      cv.width = dims.w;
      cv.height = dims.h;
    }
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, dims.w, dims.h);
    const m = maskRef.current;
    const paint = (x: number, y: number, alt: boolean) => {
      if (x < 0 || y < 0 || x >= dims.w || y >= dims.h) return;
      ctx.fillStyle = alt ? "#101010" : "#ffffff";
      ctx.fillRect(x, y, 1, 1);
    };
    if (m && selBox) {
      const x0 = Math.max(0, selBox.x - 1), y0 = Math.max(0, selBox.y - 1);
      const x1 = Math.min(dims.w - 1, selBox.x + selBox.w), y1 = Math.min(dims.h - 1, selBox.y + selBox.h);
      const sel = (x: number, y: number) => x >= 0 && y >= 0 && x < dims.w && y < dims.h && m[y * dims.w + x] === 1;
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          if (!sel(x, y)) continue;
          const edge =
            !sel(x, y - 1) || !sel(x, y + 1) || !sel(x - 1, y) || !sel(x + 1, y);
          if (edge) paint(x, y, ((x + y) & 2) === 0);
        }
      }
    }
    if (dragBox && strokeRef.current?.kind === "marquee") {
      const { x, y, w, h } = dragBox;
      for (let i = 0; i < w; i++) {
        paint(x + i, y, (i & 2) === 0);
        paint(x + i, y + h - 1, (i & 2) === 0);
      }
      for (let j = 0; j < h; j++) {
        paint(x, y + j, (j & 2) === 0);
        paint(x + w - 1, y + j, (j & 2) === 0);
      }
    }
  }, [selVer, dims, selBox, dragBox]);

  // 4×4 tiling preview (check for seams)
  useEffect(() => {
    const cv = tileCanvasRef.current;
    const src = canvasRef.current;
    if (!cv || !src || !tileOpen) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, cv.width, cv.height);
    const N = 4;
    const cell = cv.width / N;
    for (let ty = 0; ty < N; ty++) {
      for (let tx = 0; tx < N; tx++) {
        ctx.drawImage(src, 0, 0, src.width, src.height, tx * cell, ty * cell, cell, cell);
      }
    }
  }, [tileOpen, version, dims]);

  // keyboard shortcuts (ignored while typing in inputs)
  useEffect(() => {
    if (!current) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (document.querySelector(".modal-overlay")) return;
      const k = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) {
        if (k === "z") { e.preventDefault(); undo(); }
        else if (k === "a") { e.preventDefault(); selectAll(); }
        else if (k === "d") { e.preventDefault(); clearMask(); }
        else if (k === "c") { e.preventDefault(); copySel(); }
        else if (k === "x") { e.preventDefault(); cutSel(); }
        else if (k === "v") { e.preventDefault(); pasteClip(); }
        else if (k === "s") { e.preventDefault(); void save(); }
        return;
      }
      if (k === "b") setTool("pencil");
      else if (k === "e") setTool("eraser");
      else if (k === "g") setTool("fill");
      else if (k === "i") setTool("picker");
      else if (k === "m") setTool("marquee");
      else if (k === "w") setTool("wand");
      else if (k === "l") setTool("line");
      else if (k === "r") setTool("rect");
      else if (k === "o") setTool("ellipse");
      else if (k === "t") setTool("stamp");
      else if (k === "delete" || k === "backspace") {
        if (maskRef.current) { e.preventDefault(); eraseSelection(); }
      } else if (k === "escape") clearMask();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const transformPixels = (fn: (w: number, h: number) => { w: number; h: number; map: (x: number, y: number) => [number, number] }) => {
    const d = dataRef.current;
    if (!d || !dims) return;
    pushUndo();
    const { w, h, map } = fn(dims.w, dims.h);
    const out = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < dims.h; y++) {
      for (let x = 0; x < dims.w; x++) {
        const [nx, ny] = map(x, y);
        const si = (y * dims.w + x) * 4;
        const di = (ny * w + nx) * 4;
        out[di] = d[si];
        out[di + 1] = d[si + 1];
        out[di + 2] = d[si + 2];
        out[di + 3] = d[si + 3];
      }
    }
    dataRef.current = out;
    setDims({ w, h });
    applyMask(null);
    setDirty(true);
    setVersion((v) => v + 1);
  };

  const flipH = () => transformPixels((w, h) => ({ w, h, map: (x, y) => [w - 1 - x, y] }));
  const flipV = () => transformPixels((w, h) => ({ w, h, map: (x, y) => [x, h - 1 - y] }));
  const rotate90 = () => transformPixels((w, h) => ({ w: h, h: w, map: (x, y) => [h - 1 - y, x] }));

  const replaceSwatch = () => {
    const d = dataRef.current;
    if (!d || !swatch || swatch === color) return;
    pushUndo();
    const [from, to] = [swatch, color];
    const mask = maskRef.current;
    for (let p = 0; p < d.length / 4; p++) {
      if (mask && !mask[p]) continue;
      const i = p * 4;
      if (d[i + 3] === 0) continue;
      if (rgbToHex(d[i], d[i + 1], d[i + 2]) === from) {
        const [r, g, b] = hexToRgb(to);
        d[i] = r;
        d[i + 1] = g;
        d[i + 2] = b;
      }
    }
    setSwatch(to);
    setDirty(true);
    setVersion((v) => v + 1);
  };

  const save = async () => {
    const d = dataRef.current;
    if (!d || !dims || !current) return;
    const res = await run("Saving texture…", async () => {
      await api.savePngRgba(current.path, dims.w, dims.h, bytesToB64(new Uint8Array(d)));
      return true;
    });
    if (res) {
      setDirty(false);
      addLog(`Saved ${current.rel} (${dims.w}×${dims.h})`, "ok");
      setStatus(`Saved ${current.rel}`);
      showToast("Texture saved", "ok");
      refreshSummary();
      void emitPackChanged(current.rel, "texture");
    }
  };

  // ---- animation sidecar helpers ----
  const frameCount = useMemo(() => {
    if (!dims) return 1;
    if (dims.h > dims.w && dims.h % dims.w === 0) return dims.h / dims.w;
    return 1;
  }, [dims]);

  const frameTimings = useMemo<{ frametime: number; list: { index: number; time: number | null }[] }>(() => {
    let frametime = 1;
    const fallback = Array.from({ length: frameCount }, (_, i) => ({ index: i, time: null as number | null }));
    try {
      const obj = JSON.parse(animText.trim() || "{}");
      const a = obj?.animation ?? {};
      if (typeof a.frametime === "number" && a.frametime > 0) frametime = a.frametime;
      if (Array.isArray(a.frames) && a.frames.length > 0) {
        const list = a.frames.map((f: unknown, i: number) => {
          if (typeof f === "number") return { index: f, time: null as number | null };
          if (f && typeof f === "object" && typeof (f as { index?: number }).index === "number") {
            const o = f as { index: number; time?: number };
            return { index: o.index, time: typeof o.time === "number" ? o.time : null };
          }
          return { index: i, time: null as number | null };
        });
        return { frametime, list };
      }
    } catch {
      /* fall back to sequential frames */
    }
    return { frametime, list: fallback };
  }, [animText, frameCount]);

  // draw the current frame in the animation preview canvas
  useEffect(() => {
    const cv = animCanvasRef.current;
    const d = dataRef.current;
    if (!cv || !d || !dims) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    cv.width = 128;
    cv.height = 128;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, 128, 128);
    if (frameCount <= 1) {
      ctx.drawImage(canvasRef.current as HTMLCanvasElement, 0, 0, dims.w, dims.h, 0, 0, 128, 128);
      return;
    }
    const f = frameTimings.list[frameIdx % frameTimings.list.length] ?? { index: 0 };
    const idx = Math.max(0, Math.min(frameCount - 1, f.index));
    ctx.drawImage(canvasRef.current as HTMLCanvasElement, 0, idx * dims.w, dims.w, dims.w, 0, 0, 128, 128);
  }, [frameIdx, frameTimings, frameCount, dims, version]);

  // animation timer
  useEffect(() => {
    if (!animPlaying || frameCount <= 1) return;
    const list = frameTimings.list;
    const entry = list[frameIdx % list.length] ?? { index: 0, time: null };
    const ms = Math.max(1, (entry.time ?? frameTimings.frametime) * 50);
    const id = window.setTimeout(() => setFrameIdx((i) => (i + 1) % list.length), ms);
    return () => window.clearTimeout(id);
  }, [animPlaying, frameIdx, frameTimings, frameCount]);

  const saveAnim = async (text: string, remove = false) => {
    if (!current) return;
    const res = await run("Saving .mcmeta…", async () => api.writeAnimation(current.path, remove ? "" : text));
    if (res) {
      setAnim(res);
      setAnimText(remove ? "" : res.raw);
      setAnimPlaying(false);
      setFrameIdx(0);
      addLog(res.exists ? `Saved ${current.rel}.mcmeta` : `Removed ${current.rel}.mcmeta`, "ok");
      setStatus(res.exists ? `Animation saved for ${baseName(current.rel)}` : `Animation sidecar removed from ${baseName(current.rel)}`);
      showToast(res.exists ? "Animation saved" : "Animation sidecar removed", "ok");
      void emitPackChanged(current.rel, "texture");
    }
  };

  // Click, point at a colour anywhere on the desktop (or another window) and wait — the pixel under
  // the cursor is sampled after 2.5 s so the mouse has time to travel.
  const armScreenPick = () => {
    if (screenArmed) return;
    setScreenArmed(true);
    setStatus("Screen pick: point the cursor at the colour you want…");
    screenTimer.current = window.setTimeout(() => {
      void (async () => {
        try {
          const c = await api.pickScreenColor();
          setColor(c.hex);
          setSwatch(c.hex);
          rememberColor(c.hex);
          setStatus(`Picked ${c.hex} from the screen`);
          addLog(`Screen colour picked: ${c.hex}`, "info");
        } catch (e) {
          showToast(errText(e), "error");
          setStatus("Screen pick failed");
        } finally {
          setScreenArmed(false);
        }
      })();
    }, 2500);
  };

  if (!packDir) {
    return (
      <div className="page">
        <div className="card hero-empty">
          <div className="hero-glyph">
            <Icon name="pencil" size={40} />
          </div>
          <h2>Texture editor</h2>
          <p>Select a resource pack to paint textures pixel by pixel and edit their animation sidecars.</p>
          <button className="btn btn-primary btn-lg" onClick={() => void selectPack()}>
            <Icon name="folder" size={18} /> Select pack folder
          </button>
        </div>
      </div>
    );
  }

  const canvasCss = dims ? `${dims.w * zoom}px` : "0px";
  const gridStep = zoom >= 8 ? zoom : zoom >= 4 ? zoom * 4 : zoom * 8;

  return (
    <div className="page page-fill">
      {error && <div className="card error-card">{error}</div>}
      <div className="editor-layout">
        <div className="card models-list-card">
          <div className="search-field">
            <Icon name="search" size={15} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter textures…" spellCheck={false} />
          </div>
          <div className="models-list">
            {filtered.map((t) => (
              <button key={t.rel} className={`model-item ${current?.rel === t.rel ? "active" : ""}`} onClick={() => void openTexture(t)} title={t.rel}>
                <Icon name="image" size={13} />
                <span className="ellipsis">{t.rel.replace(/^assets\/[^/]+\/textures\//, "")}</span>
                {t.width ? (
                  <span className="muted small">
                    {t.width}×{t.height}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
          <div className="models-count muted small">{filtered.length} texture(s)</div>
        </div>

        <div className="card editor-card">
          {(tabs.length > 0 || current) && (
            <div className="editor-tabs" role="tablist">
              {tabs.map((t) => (
                <div key={t.entry.rel} className="editor-tab" title={t.entry.rel}>
                  <button className="editor-tab-main" role="tab" onClick={() => void openTexture(t.entry)}>
                    {t.dirty && <span className="tab-dot" title="Unsaved changes" />}
                    <span className="ellipsis">{baseName(t.entry.rel)}</span>
                  </button>
                  <button className="tab-close" title="Close tab" onClick={() => void closeOtherTab(t)}>
                    ×
                  </button>
                </div>
              ))}
              {current && (
                <div className="editor-tab active" role="tab" title={current.rel}>
                  <button className="editor-tab-main" role="tab" aria-selected="true">
                    {dirty && <span className="tab-dot" title="Unsaved changes" />}
                    <span className="ellipsis">{baseName(current.rel)}</span>
                  </button>
                  <button className="tab-close" title="Close tab" onClick={() => void closeActiveTab()}>
                    ×
                  </button>
                </div>
              )}
            </div>
          )}
          {current && dims ? (
            <>
              <div className="editor-head">
                <span className="mono ellipsis">{current.rel.replace(/^assets\/[^/]+\/textures\//, "")}</span>
                <span className="muted small">
                  {dims.w}×{dims.h}
                </span>
                <span className={`badge ${dirty ? "badge-warn" : "badge-ok"}`}>{dirty ? "Unsaved" : "Saved"}</span>
              </div>
              <div className="pixel-toolbar">
                <div className="tool-buttons">
                  {DRAW_TOOLS.map((t) => (
                    <button key={t} className={`btn btn-sm ${tool === t ? "btn-primary" : "btn-ghost"}`} onClick={() => setTool(t)} title={`${TOOL_LABEL[t]} (${TOOL_KEYS[t]})`}>
                      {TOOL_LABEL[t]}
                    </button>
                  ))}
                </div>
                <div className="tool-buttons">
                  {SELECT_TOOLS.map((t) => (
                    <button
                      key={t}
                      className={`btn btn-sm ${tool === t ? "btn-primary" : "btn-ghost"}`}
                      onClick={() => setTool(t)}
                      title={t === "marquee" ? `Select a rectangular area (${TOOL_KEYS[t]})` : `Magic wand: select by colour — Shift-click adds (${TOOL_KEYS[t]})`}
                    >
                      {TOOL_LABEL[t]}
                    </button>
                  ))}
                </div>
                <div className="tool-buttons">
                  {SHAPE_TOOLS.map((t) => (
                    <button key={t} className={`btn btn-sm ${tool === t ? "btn-primary" : "btn-ghost"}`} onClick={() => setTool(t)} title={`Draw a ${TOOL_LABEL[t].toLowerCase()} in the brush colour (${TOOL_KEYS[t]})`}>
                      {TOOL_LABEL[t]}
                    </button>
                  ))}
                </div>
                <div className="tool-buttons">
                  {STAMP_TOOLS.map((t) => (
                    <button
                      key={t}
                      className={`btn btn-sm ${tool === t ? "btn-primary" : "btn-ghost"}`}
                      onClick={() => setTool(t)}
                      title={`Stamp the copied selection at the click point — drag repeats (${TOOL_KEYS[t]})`}
                    >
                      {TOOL_LABEL[t]}
                    </button>
                  ))}
                </div>
                <label className="field-inline">
                  <span className="small muted">Colour</span>
                  <input
                    type="color"
                    value={/^#[0-9a-fA-F]{6}$/.test(color) ? color : "#ffffff"}
                    onChange={(e) => {
                      setColor(e.target.value);
                      rememberColor(e.target.value);
                    }}
                    className="color-input"
                  />
                  <input
                    className="hex-input mono"
                    value={colorText}
                    onChange={(e) => {
                      const v = e.target.value.trim();
                      setColorText(v);
                      if (/^#[0-9a-fA-F]{6}$/.test(v)) {
                        setColor(v.toLowerCase());
                        rememberColor(v.toLowerCase());
                      }
                    }}
                    spellCheck={false}
                    title="Hex colour (#rrggbb) — also shown as RGB under the palette"
                  />
                </label>
                <label className="field-inline">
                  <span className="small muted">Brush</span>
                  <select className="select-sm" value={brush} onChange={(e) => setBrush(Number(e.target.value))}>
                    {[1, 2, 3, 5, 9].map((b) => (
                      <option key={b} value={b}>
                        {b}px
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field-inline">
                  <span className="small muted">Zoom</span>
                  <select className="select-sm" value={zoom} onChange={(e) => setZoom(Number(e.target.value))}>
                    {[1, 2, 4, 6, 8, 12, 16].map((z) => (
                      <option key={z} value={z}>
                        {z}×
                      </option>
                    ))}
                  </select>
                </label>
                <div className="tool-buttons">
                  <button className="btn btn-ghost btn-sm" onClick={flipH} title="Flip horizontally">
                    Flip H
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={flipV} title="Flip vertically">
                    Flip V
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={rotate90} title="Rotate 90° clockwise">
                    Rotate
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={undo} disabled={undoCount === 0}>
                    <Icon name="refresh" size={14} /> Undo ({undoCount})
                  </button>
                </div>
                <button
                  className={`btn btn-sm ${refOpen ? "btn-primary" : "btn-ghost"}`}
                  onClick={() => setRefOpen((v) => !v)}
                  title="Show a second texture beside the canvas — click it to pick colours"
                >
                  <Icon name="eye" size={14} /> Reference
                </button>
                <button className={`btn btn-sm ${gridOn ? "btn-primary" : "btn-ghost"}`} onClick={() => setGridOn((v) => !v)} title="Pixel grid overlay">
                  Grid
                </button>
                <button className={`btn btn-sm ${tileOpen ? "btn-primary" : "btn-ghost"}`} onClick={() => setTileOpen((v) => !v)} title="4×4 tiling preview to check for seams">
                  Tiles
                </button>
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => void api.openEditorWindow("texture", packDir, current.rel).catch((e) => showToast(errText(e), "error"))}
                  title="Pop this texture out into its own window"
                >
                  <Icon name="external" size={14} /> Pop out
                </button>
                <button
                  className={`btn btn-sm ${screenArmed ? "btn-primary" : "btn-ghost"}`}
                  onClick={armScreenPick}
                  disabled={screenArmed}
                  title="Pick a colour from anywhere on the screen: click, point at the colour, wait a moment"
                >
                  <Icon name="eye" size={14} /> {screenArmed ? "Point & wait…" : "Screen pick"}
                </button>
                <button className="btn btn-primary btn-sm" onClick={() => void save()} disabled={!dirty || busy}>
                  <Icon name="save" size={14} /> Save
                </button>
              </div>
              <div className="sel-row">
                <label className="checkbox small" title="Mirror every stroke across the vertical centre line">
                  <input type="checkbox" checked={symX} onChange={(e) => setSymX(e.target.checked)} />
                  <span>Mirror X</span>
                </label>
                <label className="checkbox small" title="Mirror every stroke across the horizontal centre line">
                  <input type="checkbox" checked={symY} onChange={(e) => setSymY(e.target.checked)} />
                  <span>Mirror Y</span>
                </label>
                {tool === "wand" && (
                  <>
                    <label className="field-inline">
                      <span className="small muted">Tolerance {wandTol}%</span>
                      <input type="range" min={0} max={100} value={wandTol} onChange={(e) => setWandTol(Number(e.target.value))} />
                    </label>
                    <label className="checkbox small">
                      <input type="checkbox" checked={wandGlobal} onChange={(e) => setWandGlobal(e.target.checked)} />
                      <span>Whole texture</span>
                    </label>
                    <span className="muted small">Shift-click adds to the selection</span>
                  </>
                )}
                {SHAPE_TOOLS.includes(tool) && (
                  <label className="checkbox small">
                    <input type="checkbox" checked={shapeFill} onChange={(e) => setShapeFill(e.target.checked)} />
                    <span>Filled shape</span>
                  </label>
                )}
                <span className="spacer" />
                <span className={`badge ${selCount > 0 ? "badge-ok" : "badge-muted"}`} title="Current selection">
                  {selCount > 0 ? `${selCount} px selected${selBox ? ` · ${selBox.w}×${selBox.h}` : ""}` : "No selection"}
                </span>
                <button className="btn btn-ghost btn-sm" onClick={selectAll} title="Select the whole texture">All</button>
                <button className="btn btn-ghost btn-sm" onClick={clearMask} disabled={selCount === 0}>None</button>
                <button className="btn btn-ghost btn-sm" onClick={copySel} disabled={selCount === 0}>Copy</button>
                <button className="btn btn-ghost btn-sm" onClick={cutSel} disabled={selCount === 0}>Cut</button>
                <button className="btn btn-ghost btn-sm" onClick={pasteClip} disabled={clipCount === 0} title="Paste at the selection's top-left corner">Paste</button>
                <button className="btn btn-ghost btn-sm" onClick={() => quickOp("invert")} disabled={adjustOpen} title="Invert colours (selection or whole texture)">Invert</button>
                <button className="btn btn-ghost btn-sm" onClick={() => quickOp("desaturate")} disabled={adjustOpen}>Desaturate</button>
                <button className="btn btn-ghost btn-sm" onClick={() => quickOp("grayscale")} disabled={adjustOpen}>Grayscale</button>
                <button className="btn btn-ghost btn-sm" onClick={applyDither} disabled={adjustOpen} title="Fill a 50% checkerboard of the current colour over the selection (or whole texture)">Dither</button>
                <button className="btn btn-ghost btn-sm" onClick={outlinePixels} disabled={adjustOpen} title="Add a 1-pixel outline in the current colour around every opaque pixel">Outline</button>
                <button
                  className={`btn btn-sm ${adjustOpen ? "btn-primary" : "btn-ghost"}`}
                  onClick={() => (adjustOpen ? cancelAdjust() : openAdjust())}
                  title="Hue, saturation, lightness, brightness and contrast with live preview"
                >
                  Adjust…
                </button>
              </div>
              {adjustOpen && (
                <div className="adjust-panel">
                  {ADJUST_SLIDERS.map(([key, label, min, max]) => (
                    <label key={key} className="adjust-field">
                      <span className="small muted">
                        {label} <span className="mono">{adj[key] > 0 ? `+${adj[key]}` : adj[key]}</span>
                      </span>
                      <input
                        type="range"
                        min={min}
                        max={max}
                        value={adj[key]}
                        onChange={(e) => previewAdjust({ ...adj, [key]: Number(e.target.value) })}
                      />
                    </label>
                  ))}
                  <span className="muted small">
                    Applies to {selCount > 0 ? "the selection" : "the whole texture"} — preview updates live.
                  </span>
                  <button className="btn btn-primary btn-sm" onClick={applyAdjust}>
                    Apply
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={cancelAdjust}>
                    Cancel
                  </button>
                </div>
              )}
              <div className={`editor-stage-wrap ${refOpen ? "with-ref" : ""}`}>
                <div className="editor-stage">
                  <div className="pixel-wrap" style={{ width: canvasCss, height: dims ? `${dims.h * zoom}px` : "0px" }}>
                    <canvas
                      ref={canvasRef}
                      className="pixel-canvas pixelated"
                      style={{ width: canvasCss, height: dims ? `${dims.h * zoom}px` : "0px" }}
                      onPointerDown={onPointerDown}
                      onPointerMove={onPointerMove}
                      onPointerUp={onPointerUp}
                      onPointerCancel={onPointerUp}
                      onPointerLeave={() => setHover("")}
                    />
                    <canvas
                      ref={overlayCanvasRef}
                      className="pixel-overlay pixelated"
                      style={{ width: canvasCss, height: dims ? `${dims.h * zoom}px` : "0px" }}
                    />
                    {gridOn && dims && (
                      <div
                        className="pixel-grid"
                        style={{
                          backgroundImage:
                            "linear-gradient(to right, rgba(255,255,255,0.30) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.30) 1px, transparent 1px)",
                          backgroundSize: `${gridStep}px ${gridStep}px`,
                        }}
                      />
                    )}
                  </div>
                </div>
                {refOpen && (
                  <div className="ref-pane">
                    <div className="ref-head">
                      <span className="small">Reference</span>
                      <button className="icon-btn" onClick={() => setRefOpen(false)} title="Hide reference">
                        <Icon name="close" size={15} />
                      </button>
                    </div>
                    <select className="select-sm ref-select" value={refRel} onChange={(e) => void loadReference(e.target.value)}>
                      <option value="">Pick a texture…</option>
                      {textures
                        .filter((t) => t.rel.includes("/textures/") && current?.rel !== t.rel)
                        .map((t) => (
                          <option key={t.rel} value={t.rel}>
                            {t.rel.replace(/^assets\/[^/]+\/textures\//, "")}
                          </option>
                        ))}
                    </select>
                    {refPixels ? (
                      <>
                        <canvas
                          ref={refCanvasRef}
                          className="pixelated ref-canvas"
                          onPointerDown={pickFromRef}
                          title="Click to pick a colour"
                        />
                        <div className="muted small">Click the reference to use its colour as the brush colour.</div>
                      </>
                    ) : (
                      <div className="muted small">
                        Pick another texture from the pack to compare it with — or click it to sample colours. Unsaved open tabs work too.
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div className="palette-row">
                <span className="small muted">Recent</span>
                <div className="palette-swatches">
                  {(config?.recent_colors ?? []).length === 0 && (
                    <span className="muted small">Colours you pick or paint with appear here.</span>
                  )}
                  {(config?.recent_colors ?? []).map((hex) => (
                    <button
                      key={hex}
                      className={`swatch ${color === hex ? "active" : ""}`}
                      style={{ background: hex }}
                      title={`${hex} (recent)`}
                      onClick={() => {
                        setColor(hex);
                        setSwatch(hex);
                      }}
                    />
                  ))}
                </div>
                <span className="spacer" />
                <span className="hover-readout mono small muted" title="Pixel under the cursor: x, y · hex · rgba">
                  {hover || "—"}
                </span>
              </div>
              <div className="palette-row">
                <span className="small muted">Palette</span>
                <div className="palette-swatches">
                  {palette.map((p) => (
                    <button
                      key={p.hex}
                      className={`swatch ${swatch === p.hex ? "active" : ""}`}
                      style={{ background: p.hex }}
                      title={`${p.hex} · ${p.count} px (click: paint & mark for replace)`}
                      onClick={() => {
                        setColor(p.hex);
                        setSwatch(p.hex);
                        rememberColor(p.hex);
                      }}
                    />
                  ))}
                </div>
              </div>
              <div className="toolbar-row">
                <button className="btn btn-ghost btn-sm" onClick={replaceSwatch} disabled={!swatch || swatch === color}>
                  Replace all {swatch ?? "…"} pixels with {color}
                </button>
                <span className="spacer" />
                <span className="muted small">Shortcuts: B E G I · M W · L R O · Ctrl+Z / A / D / C / X / V / S · Del clears</span>
              </div>
              {tileOpen && (
                <div className="tile-row">
                  <canvas ref={tileCanvasRef} width={96} height={96} className="pixelated tile-canvas" title="Tiled 4×4 preview" />
                  <div className="muted small">Tiling preview (4×4) — judge whether the texture repeats without seams.</div>
                </div>
              )}
            </>
          ) : (
            <div className="empty-inline grow-center">
              <Icon name="pencil" size={22} />
              <span>Pick a texture on the left to edit its pixels.</span>
            </div>
          )}
        </div>

        <div className="card anim-card">
          <div className="editor-head">
            <span>Animation</span>
            {anim?.exists ? <span className="badge badge-ok">.mcmeta</span> : <span className="badge badge-muted">static</span>}
          </div>
          {current && dims ? (
            <>
              <div className="anim-preview">
                <canvas ref={animCanvasRef} width={128} height={128} className="pixelated" />
                <div className="anim-meta">
                  {frameCount > 1 ? (
                    <>
                      <div className="small">
                        Strip: <strong>{frameCount}</strong> frames of {dims.w}×{dims.w}
                      </div>
                      <div className="muted small">
                        Frame {(frameIdx % Math.max(1, frameTimings.list.length)) + 1} / {frameTimings.list.length} · frametime{" "}
                        {frameTimings.frametime}
                      </div>
                      <div className="toolbar-row">
                        <button className="btn btn-ghost btn-sm" onClick={() => setAnimPlaying((p) => !p)}>
                          <Icon name={animPlaying ? "clock" : "play"} size={14} /> {animPlaying ? "Pause" : "Play"}
                        </button>
                        <button className="btn btn-ghost btn-sm" onClick={() => setFrameIdx((i) => (i + 1) % Math.max(1, frameTimings.list.length))}>
                          Next frame
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="muted small">
                      This texture is a single frame (height equals width). To animate it, make the PNG a vertical strip —
                      width × (frames × width), e.g. 16×64 for four frames — by importing or resizing one; the timeline
                      and playback appear here automatically.
                    </div>
                  )}
                </div>
              </div>
              <textarea
                className="json-editor anim-editor"
                value={animText}
                spellCheck={false}
                placeholder='{"animation": {"frametime": 2}}'
                onChange={(e) => setAnimText(e.target.value)}
              />
              {frameCount > 1 && (
                <div className="anim-builder">
                  <div className="anim-controls">
                    <label className="field-inline">
                      <span className="small muted">Frame time</span>
                      <input
                        className="num-input"
                        type="number"
                        min={1}
                        max={200}
                        value={frameTimings.frametime}
                        onChange={(e) => {
                          const v = Math.max(1, Number(e.target.value) || 1);
                          patchAnimObj((a) => {
                            a.frametime = v;
                          });
                        }}
                        title="Ticks per frame (1 tick = 50 ms)"
                      />
                      <span className="muted small">ticks</span>
                    </label>
                    <label className="checkbox small">
                      <input
                        type="checkbox"
                        checked={Boolean((() => { try { return (JSON.parse(animText.trim() || "{}")?.animation ?? {}).interpolate; } catch { return false; } })())}
                        onChange={(e) =>
                          patchAnimObj((a) => {
                            a.interpolate = e.target.checked;
                          })
                        }
                      />
                      <span>Interpolate frames</span>
                    </label>
                    <button
                      className="btn btn-ghost btn-sm"
                      onClick={() =>
                        patchAnimObj((a) => {
                          delete a.frames;
                        })
                      }
                      disabled={!(animText.includes("\"frames\""))}
                      title="Reset playback to 0, 1, 2… (removes per-frame times)"
                    >
                      Sequential
                    </button>
                  </div>
                  <div className="frame-timeline" role="list" aria-label="Frame timeline">
                    {frameTimings.list.map((f, i) => (
                      <div key={`${i}-${f.index}`} className={`frame-chip ${i === frameIdx % Math.max(1, frameTimings.list.length) ? "active" : ""}`}>
                        <button
                          className="frame-thumb"
                          onClick={() => setFrameIdx(i)}
                          title={`Playback frame ${i + 1} — strip frame ${f.index}`}
                        >
                          {f.index}
                        </button>
                        <input
                          className="num-input frame-time"
                          type="number"
                          min={1}
                          max={200}
                          value={f.time ?? ""}
                          placeholder={String(frameTimings.frametime)}
                          title="Duration for this frame in ticks (empty = frame time)"
                          onChange={(e) => {
                            const raw = e.target.value.trim();
                            const list = frameTimings.list.map((x) => ({ index: x.index, time: x.time }));
                            list[i] = { ...list[i], time: raw === "" ? null : Math.max(1, Number(raw) || 1) };
                            writeFrames(list);
                          }}
                        />
                        <div className="frame-btns">
                          <button
                            className="mini-btn"
                            title="Move earlier"
                            disabled={i === 0}
                            onClick={() => {
                              const list = frameTimings.list.map((x) => ({ index: x.index, time: x.time }));
                              const t = list[i - 1];
                              list[i - 1] = list[i];
                              list[i] = t;
                              writeFrames(list);
                            }}
                          >
                            ◀
                          </button>
                          <button
                            className="mini-btn"
                            title="Move later"
                            disabled={i === frameTimings.list.length - 1}
                            onClick={() => {
                              const list = frameTimings.list.map((x) => ({ index: x.index, time: x.time }));
                              const t = list[i + 1];
                              list[i + 1] = list[i];
                              list[i] = t;
                              writeFrames(list);
                            }}
                          >
                            ▶
                          </button>
                          <button
                            className="mini-btn"
                            title="Duplicate this frame in playback"
                            onClick={() => {
                              const list = frameTimings.list.map((x) => ({ index: x.index, time: x.time }));
                              list.splice(i + 1, 0, { ...list[i] });
                              writeFrames(list);
                            }}
                          >
                            ⧉
                          </button>
                          <button
                            className="mini-btn danger"
                            title="Skip this frame in playback"
                            disabled={frameTimings.list.length <= 1}
                            onClick={() => {
                              const list = frameTimings.list.map((x) => ({ index: x.index, time: x.time }));
                              list.splice(i, 1);
                              writeFrames(list);
                            }}
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="muted small">
                    Frame time is in ticks (1 tick = 50 ms). Reorder, duplicate or skip frames here — the changes go into
                    the .mcmeta when you press <strong>Save .mcmeta</strong>. Loop ≈{" "}
                    {Math.round(frameTimings.list.reduce((sum, f) => sum + (f.time ?? frameTimings.frametime), 0) * 50)} ms.
                  </div>
                </div>
              )}
              <div className="toolbar-row">
                <button className="btn btn-ghost btn-sm" onClick={() => setAnimText(DEFAULT_ANIM)}>
                  Insert template
                </button>
                <button className="btn btn-primary btn-sm" onClick={() => void saveAnim(animText)} disabled={busy}>
                  <Icon name="save" size={14} /> Save .mcmeta
                </button>
                <button className="btn btn-ghost btn-sm" onClick={() => void saveAnim("", true)} disabled={busy || !anim?.exists}>
                  <Icon name="trash" size={14} /> Remove
                </button>
              </div>
              <div className="muted small">
                The sidecar is stored next to the PNG as <span className="mono">{current.rel.split("/").pop()}.mcmeta</span>.
                Saving an empty textarea removes it.
              </div>
            </>
          ) : (
            <div className="empty-inline small">
              <Icon name="clock" size={15} /> Open a texture to edit its animation settings.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
