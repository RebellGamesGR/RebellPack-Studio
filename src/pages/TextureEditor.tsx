import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, baseName, emitPackChanged, errText, joinPath, myWindowLabel, type AnimInfo, type TextureEntry } from "../api";
import { Icon } from "../components/Icon";
import { useStudio } from "../store";

type Tool = "pencil" | "eraser" | "fill" | "picker";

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
  const { packDir, selectPack, addLog, setStatus, showToast, run, busy, refreshSummary, confirm, pendingTexture, setPendingTexture } = useStudio();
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

  const setPixel = (x: number, y: number, rgba: [number, number, number, number]) => {
    const d = dataRef.current;
    if (!d || !dims) return;
    const r = Math.max(0, brush >>> 1);
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const px = x + dx;
        const py = y + dy;
        if (px < 0 || py < 0 || px >= dims.w || py >= dims.h) continue;
        const i = (py * dims.w + px) * 4;
        d[i] = rgba[0];
        d[i + 1] = rgba[1];
        d[i + 2] = rgba[2];
        d[i + 3] = rgba[3];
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
    const i0 = (sy * dims.w + sx) * 4;
    const target: [number, number, number, number] = [d[i0], d[i0 + 1], d[i0 + 2], d[i0 + 3]];
    if (target[0] === rgb[0] && target[1] === rgb[1] && target[2] === rgb[2] && target[3] === 255) return;
    const fits = (i: number) => d[i] === target[0] && d[i + 1] === target[1] && d[i + 2] === target[2] && d[i + 3] === target[3];
    const stack: [number, number][] = [[sx, sy]];
    while (stack.length) {
      const [x, y] = stack.pop() as [number, number];
      if (x < 0 || y < 0 || x >= dims.w || y >= dims.h) continue;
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
      return;
    }
    if (tool === "fill") {
      floodFill(x, y, hexToRgb(color));
    } else {
      const rgb = hexToRgb(color);
      setPixel(x, y, tool === "eraser" ? [0, 0, 0, 0] : [rgb[0], rgb[1], rgb[2], 255]);
    }
    setVersion((v) => v + 1);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!current) return;
    const p = pixelAt(e);
    if (!p) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pushUndo();
    if (tool === "picker") {
      applyAt(p[0], p[1]);
      return;
    }
    drawingRef.current = true;
    setDirty(true);
    applyAt(p[0], p[1]);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !current) return;
    const p = pixelAt(e);
    if (!p) return;
    applyAt(p[0], p[1]);
  };
  const onPointerUp = () => {
    drawingRef.current = false;
  };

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
    for (let i = 0; i < d.length; i += 4) {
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

  const frameTimings = useMemo(() => {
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
                  {(["pencil", "eraser", "fill", "picker"] as Tool[]).map((t) => (
                    <button key={t} className={`btn btn-sm ${tool === t ? "btn-primary" : "btn-ghost"}`} onClick={() => setTool(t)} title={t}>
                      {t === "pencil" ? "Pencil" : t === "eraser" ? "Eraser" : t === "fill" ? "Fill" : "Pick"}
                    </button>
                  ))}
                </div>
                <label className="field-inline">
                  <span className="small muted">Colour</span>
                  <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="color-input" />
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
              <div className={`editor-stage-wrap ${refOpen ? "with-ref" : ""}`}>
                <div className="editor-stage">
                  <canvas
                    ref={canvasRef}
                    className="pixel-canvas pixelated"
                    style={{ width: canvasCss, height: dims ? `${dims.h * zoom}px` : "0px" }}
                    onPointerDown={onPointerDown}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerUp}
                    onPointerCancel={onPointerUp}
                  />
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
                      }}
                    />
                  ))}
                </div>
              </div>
              <div className="toolbar-row">
                <button className="btn btn-ghost btn-sm" onClick={replaceSwatch} disabled={!swatch || swatch === color}>
                  Replace all {swatch ?? "…"} pixels with {color}
                </button>
              </div>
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
                    <div className="muted small">This texture is a single frame (height equals width), so it has no animation strip.</div>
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
