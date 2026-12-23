import { useEffect, useMemo, useRef, useState } from "react";
import { api, errText, joinPath, type ModelInfo, type PreviewTexture, type TextureEntry } from "../api";
import { Icon } from "../components/Icon";
import { useStudio } from "../store";

type Tab = "model" | "gui";

function imgFromDataUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image could not be decoded"));
    img.src = url;
  });
}

export default function Preview() {
  const { packDir, selectPack, addLog, showToast } = useStudio();
  const [tab, setTab] = useState<Tab>("model");

  // ---- model preview ----
  const [models, setModels] = useState<{ rel: string; src: "pack" | "vanilla" }[]>([]);
  const [modelQuery, setModelQuery] = useState("");
  const [modelRel, setModelRel] = useState("");
  const [info, setInfo] = useState<ModelInfo | null>(null);
  const [modelError, setModelError] = useState<string | null>(null);
  const [texByVar, setTexByVar] = useState<Record<string, string>>({});
  const modelCanvas = useRef<HTMLCanvasElement | null>(null);

  // ---- gui overlay ----
  const [textures, setTextures] = useState<TextureEntry[]>([]);
  const [guiQuery, setGuiQuery] = useState("");
  const [guiRel, setGuiRel] = useState("");
  const [guiError, setGuiError] = useState<string | null>(null);
  const [showVanilla, setShowVanilla] = useState(true);
  const [packAlpha, setPackAlpha] = useState(100);
  const [vanillaAvailable, setVanillaAvailable] = useState<boolean | null>(null);
  const [guiHasVanilla, setGuiHasVanilla] = useState(false);
  const guiCanvas = useRef<HTMLCanvasElement | null>(null);
  const guiImages = useRef<{ pack: HTMLImageElement | null; vanilla: HTMLImageElement | null }>({ pack: null, vanilla: null });

  // load model list (pack + vanilla 26.4 models) + textures
  useEffect(() => {
    if (!packDir) {
      setModels([]);
      setTextures([]);
      setInfo(null);
      return;
    }
    api
      .listAllModels(packDir)
      .then((l) => {
        setModels([
          ...l.pack.map((rel) => ({ rel, src: "pack" as const })),
          ...l.vanilla.map((rel) => ({ rel, src: "vanilla" as const })),
        ]);
        setVanillaAvailable(l.vanillaAvailable);
      })
      .catch(() => setModels([]));
    api
      .listTextures(packDir)
      .then((list) => setTextures(list))
      .catch(() => setTextures([]));
    api
      .vanillaStatus()
      .then((s) => setVanillaAvailable(s.available))
      .catch(() => setVanillaAvailable(false));
    setInfo(null);
    setModelRel("");
    setGuiRel("");
  }, [packDir]);

  const filteredModels = useMemo(() => {
    const q = modelQuery.trim().toLowerCase();
    const list = q ? models.filter((m) => m.rel.toLowerCase().includes(q)) : models;
    return list.slice(0, 500);
  }, [models, modelQuery]);

  const reloadModels = async () => {
    if (!packDir) return;
    try {
      const l = await api.listAllModels(packDir);
      setModels([
        ...l.pack.map((rel) => ({ rel, src: "pack" as const })),
        ...l.vanilla.map((rel) => ({ rel, src: "vanilla" as const })),
      ]);
      setVanillaAvailable(l.vanillaAvailable);
    } catch {
      /* ignore */
    }
  };

  const downloadVanilla = async () => {
    try {
      showToast("Downloading the vanilla library…", "info");
      const st = await api.downloadVanilla();
      setVanillaAvailable(st.available);
      showToast("Vanilla library downloaded", "ok");
      await reloadModels();
    } catch (e) {
      showToast(errText(e), "error");
    }
  };

  const loadTex = async (t: PreviewTexture, dir: string): Promise<HTMLImageElement | null> => {
    try {
      let b64: string;
      if (t.inPack) {
        const d = await api.loadTexture(joinPath(dir, t.pngRel));
        b64 = d.b64;
      } else if (t.vanilla) {
        b64 = await api.vanillaAssetB64(t.pngRel);
      } else {
        return null;
      }
      return await imgFromDataUrl(`data:image/png;base64,${b64}`);
    } catch {
      return null;
    }
  };

  const pickModel = async (rel: string) => {
    if (!packDir) return;
    setModelRel(rel);
    setModelError(null);
    setInfo(null);
    setTexByVar({});
    try {
      const res = await api.previewModel(
        packDir,
        rel.startsWith("items/") ? `assets/minecraft/${rel}` : `assets/minecraft/models/${rel}`,
      );
      setInfo(res);
      addLog(`Preview: ${rel} — ${res.textures.length} texture(s)${res.cube ? " (block cube)" : " (flat item)"}`, "cmd");
      const loaded: Record<string, HTMLImageElement | null> = {};
      const picks: PreviewTexture[] = [];
      const lc = (n: string) => res.textures.find((t) => t.var.toLowerCase() === n);
      const top = lc("top") ?? lc("up") ?? lc("end") ?? lc("all") ?? res.textures[0];
      const side = lc("side") ?? lc("all") ?? lc("north") ?? lc("front") ?? res.textures[0];
      const layer = lc("layer0") ?? res.textures[0];
      for (const t of [top, side, layer]) if (t && !picks.find((p) => p.var === t.var)) picks.push(t);
      for (const t of picks) loaded[t.var] = await loadTex(t, packDir);
      // draw
      const cv = modelCanvas.current;
      if (cv) drawModel(cv, res, loaded, top?.var, side?.var);
      for (const t of res.textures) {
        if (!(t.var in loaded)) loaded[t.var] = await loadTex(t, packDir);
      }
      const urls: Record<string, string> = {};
      for (const t of res.textures) {
        const img = loaded[t.var];
        if (img) urls[t.var] = img.src;
        else if (t.inPack || t.vanilla) urls[t.var] = await (async () => {
          try {
            const b64 = t.inPack ? (await api.loadTexture(joinPath(packDir, t.pngRel))).b64 : await api.vanillaAssetB64(t.pngRel);
            return `data:image/png;base64,${b64}`;
          } catch {
            return "";
          }
        })();
      }
      setTexByVar(urls);
    } catch (e) {
      setModelError(errText(e));
      showToast(errText(e), "error");
    }
  };

  const drawModel = (
    cv: HTMLCanvasElement,
    mi: ModelInfo,
    loaded: Record<string, HTMLImageElement | null>,
    topVar: string | undefined,
    sideVar: string | undefined,
  ) => {
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const W = (cv.width = 600);
    const H = (cv.height = 600);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = false;
    const topImg = (topVar && loaded[topVar]) || null;
    const sideImg = (sideVar && loaded[sideVar]) || topImg;
    const firstImg = mi.textures.map((t) => loaded[t.var]).find((i) => !!i) || null;

    const para = (img: HTMLImageElement | null, o: [number, number], u: [number, number], v: [number, number], shade: number, path: [number, number][]) => {
      if (img) {
        ctx.save();
        ctx.setTransform(u[0] / img.width, u[1] / img.width, v[0] / img.height, v[1] / img.height, o[0], o[1]);
        ctx.drawImage(img, 0, 0);
        ctx.restore();
      }
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.beginPath();
      ctx.moveTo(path[0][0], path[0][1]);
      for (let i = 1; i < path.length; i++) ctx.lineTo(path[i][0], path[i][1]);
      ctx.closePath();
      if (!img) ctx.fillStyle = "rgba(120,130,150,0.25)";
      if (!img || shade > 0) {
        if (img) ctx.fillStyle = `rgba(0,0,0,${shade})`;
        ctx.fill();
      }
      ctx.restore();
    };

    if (mi.cube) {
      const cx = W / 2;
      const cy = H / 2;
      const size = 230;
      const w = size * 0.866;
      const T: [number, number] = [cx, cy - size];
      const R: [number, number] = [cx + w, cy - size / 2];
      const Rb: [number, number] = [cx + w, cy + size / 2];
      const B: [number, number] = [cx, cy + size];
      const Lb: [number, number] = [cx - w, cy + size / 2];
      const L: [number, number] = [cx - w, cy - size / 2];
      const C: [number, number] = [cx, cy];
      // left face: L, C, B, Lb
      para(sideImg, L, [C[0] - L[0], C[1] - L[1]], [0, size], 0.22, [L, C, B, Lb]);
      // right face: C, R, Rb, B
      para(sideImg, C, [R[0] - C[0], R[1] - C[1]], [B[0] - C[0], B[1] - C[1]], 0.4, [C, R, Rb, B]);
      // top face: L, C, T, R (parallelogram origin L, u=C-L, v=T-L ... corners L, C, R, T)
      para(topImg, L, [C[0] - L[0], C[1] - L[1]], [T[0] - L[0], T[1] - L[1]], 0, [L, C, R, T]);
      if (!sideImg && !topImg) {
        ctx.fillStyle = "rgba(232,236,244,0.7)";
        ctx.font = "20px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("No texture could be loaded", cx, cy + size + 50);
      }
    } else {
      const img = (sideVar && loaded[sideVar]) || firstImg;
      if (img) {
        const s = 360;
        ctx.drawImage(img, (W - s) / 2, (H - s) / 2, s, s);
      } else {
        ctx.fillStyle = "rgba(232,236,244,0.7)";
        ctx.font = "20px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("No texture could be loaded", W / 2, H / 2);
      }
    }
  };

  // re-draw cube when textures arrive
  useEffect(() => {
    if (!info) return;
    const loaded: Record<string, HTMLImageElement | null> = {};
    const lc = (n: string) => info.textures.find((t) => t.var.toLowerCase() === n);
    const top = lc("top") ?? lc("up") ?? lc("end") ?? lc("all") ?? info.textures[0];
    const side = lc("side") ?? lc("all") ?? lc("north") ?? lc("front") ?? info.textures[0];
    let cancelled = false;
    (async () => {
      const need = [top, side, lc("layer0") ?? info.textures[0]].filter(Boolean) as PreviewTexture[];
      for (const t of need) {
        const url = texByVar[t.var];
        loaded[t.var] = url ? await imgFromDataUrl(url).catch(() => null) : null;
      }
      if (cancelled) return;
      if (modelCanvas.current) drawModel(modelCanvas.current, info, loaded, top?.var, side?.var);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info, texByVar]);

  // ---- gui overlay ----
  const guiTextures = useMemo(() => {
    const q = guiQuery.trim().toLowerCase();
    return textures
      .filter((t) => t.rel.includes("/textures/gui/"))
      .filter((t) => !q || t.rel.toLowerCase().includes(q))
      .slice(0, 300);
  }, [textures, guiQuery]);

  const pickGui = async (rel: string) => {
    if (!packDir) return;
    setGuiRel(rel);
    setGuiError(null);
    guiImages.current = { pack: null, vanilla: null };
    try {
      const packData = await api.loadTexture(joinPath(packDir, rel));
      guiImages.current.pack = await imgFromDataUrl(`data:image/png;base64,${packData.b64}`);
      try {
        const vb64 = await api.vanillaAssetB64(rel);
        guiImages.current.vanilla = await imgFromDataUrl(`data:image/png;base64,${vb64}`);
      } catch {
        guiImages.current.vanilla = null;
      }
      setGuiHasVanilla(Boolean(guiImages.current.vanilla));
      drawGui();
    } catch (e) {
      setGuiError(errText(e));
    }
  };

  const drawGui = () => {
    const cv = guiCanvas.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const pack = guiImages.current.pack;
    const van = guiImages.current.vanilla;
    const size = 560;
    cv.width = size;
    cv.height = size;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = false;
    const fit = (img: HTMLImageElement) => {
      const s = Math.min(size / img.width, size / img.height, 4);
      const w = img.width * s;
      const h = img.height * s;
      return { x: (size - w) / 2, y: (size - h) / 2, w, h };
    };
    // checkerboard hint
    ctx.fillStyle = "rgba(127,127,127,0.12)";
    for (let y = 0; y < size; y += 20) for (let x = 0; x < size; x += 20) if (((x + y) / 20) % 2 === 0) ctx.fillRect(x, y, 20, 20);
    if (van && showVanilla) {
      const r = fit(van);
      ctx.globalAlpha = 1;
      ctx.drawImage(van, r.x, r.y, r.w, r.h);
    }
    if (pack) {
      const r = fit(pack);
      ctx.globalAlpha = packAlpha / 100;
      ctx.drawImage(pack, r.x, r.y, r.w, r.h);
      ctx.globalAlpha = 1;
    }
  };

  useEffect(() => {
    drawGui();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showVanilla, packAlpha, guiRel]);

  if (!packDir) {
    return (
      <div className="page">
        <div className="card hero-empty">
          <div className="hero-glyph">
            <Icon name="eye" size={40} />
          </div>
          <h2>Live preview</h2>
          <p>Select a resource pack to preview models with their textures and compare GUI sheets against vanilla.</p>
          <button className="btn btn-primary btn-lg" onClick={() => void selectPack()}>
            <Icon name="folder" size={18} /> Select pack folder
          </button>
        </div>
      </div>
    );
  }

  const guiEntry = textures.find((t) => t.rel === guiRel);

  return (
    <div className="page page-fill">
      <div className="tabs">
        <button className={`tab ${tab === "model" ? "active" : ""}`} onClick={() => setTab("model")}>
          Model preview
        </button>
        <button className={`tab ${tab === "gui" ? "active" : ""}`} onClick={() => setTab("gui")}>
          GUI overlay
        </button>
      </div>

      {tab === "model" && (
        <>
          {models.length === 0 ? (
            <div className="card">
              <div className="empty-inline">
                <Icon name="braces" size={20} />
                <span>No models are available yet — select a pack folder first.</span>
              </div>
            </div>
          ) : (
            <div className="models-layout">
              <div className="card models-list-card">
                <div className="search-field">
                  <Icon name="search" size={15} />
                  <input value={modelQuery} onChange={(e) => setModelQuery(e.target.value)} placeholder="Filter models…" spellCheck={false} />
                </div>
                <div className="models-list">
                  {filteredModels.map((m) => (
                    <button
                      key={`${m.src}:${m.rel}`}
                      className={`model-item ${modelRel === m.rel ? "active" : ""}`}
                      onClick={() => void pickModel(m.rel)}
                      title={m.src === "vanilla" ? `${m.rel} (vanilla model)` : m.rel}
                    >
                      <Icon name="braces" size={13} />
                      <span className="ellipsis">{m.rel}</span>
                      {m.src === "vanilla" && <span className="model-src muted small">vanilla</span>}
                    </button>
                  ))}
                  {filteredModels.length === 0 && <div className="empty-inline small">No models match.</div>}
                </div>
                <div className="models-count muted small">
                  {models.length} model(s){models.some((m) => m.src === "pack") ? " · pack + vanilla" : " · vanilla 26.4"}
                </div>
              </div>
              <div className="card preview-card">
                {vanillaAvailable === false && (
                  <div className="banner-warn small">
                    <Icon name="alert" size={14} /> Vanilla models and textures need the downloaded client jar (~40 MB).{" "}
                    <button className="btn btn-ghost btn-sm" onClick={() => void downloadVanilla()}>
                      <Icon name="download" size={13} /> Download vanilla library
                    </button>
                  </div>
                )}
                {modelError && <div className="error-card">{modelError}</div>}
                {info ? (
                  <>
                    <div className="editor-head">
                      <span className="mono ellipsis">
                        {info.definition
                          ? `${info.definition.replace("assets/minecraft/", "")} → ${info.model.replace("assets/minecraft/models/", "")}`
                          : info.model.replace("assets/minecraft/models/", "")}
                      </span>
                      <span className={`badge ${info.cube ? "badge-ok" : "badge-muted"}`}>{info.cube ? "block cube" : "flat item"}</span>
                    </div>
                    <div className="preview-stage preview-stage-free">
                      <canvas ref={modelCanvas} className="model-canvas pixelated" />
                    </div>
                    <div className="tex-var-table">
                      {info.textures.map((t) => (
                        <div className="tex-var-row" key={t.var}>
                          <span className="var-thumb">{texByVar[t.var] ? <img src={texByVar[t.var]} alt="" className="pixelated" /> : null}</span>
                          <span className="mono small var-name">{t.var}</span>
                          <span className="mono small muted ellipsis">{t.reference}</span>
                          <span className={`badge ${t.inPack ? "badge-ok" : t.vanilla ? "badge-muted" : "badge-err"}`}>
                            {t.inPack ? "pack" : t.vanilla ? "vanilla" : "missing"}
                          </span>
                        </div>
                      ))}
                    </div>
                    {info.missing.length > 0 && (
                      <div className="banner-warn small">
                        {info.missing.map((m, i) => (
                          <div key={i}>{m}</div>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="empty-inline grow-center">
                    <Icon name="cube" size={22} />
                    <span>Pick a model on the left — pack models or any vanilla 26.4 model. It is rendered with the textures from your pack (or vanilla when the pack doesn't override them).</span>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {tab === "gui" && (
        <div className="models-layout">
          <div className="card models-list-card">
            <div className="search-field">
              <Icon name="search" size={15} />
              <input value={guiQuery} onChange={(e) => setGuiQuery(e.target.value)} placeholder="Filter GUI textures…" spellCheck={false} />
            </div>
            <div className="models-list">
              {guiTextures.map((t) => (
                <button key={t.rel} className={`model-item ${guiRel === t.rel ? "active" : ""}`} onClick={() => void pickGui(t.rel)} title={t.rel}>
                  <Icon name="layout" size={13} />
                  <span className="ellipsis">{t.rel.replace(/^assets\/[^/]+\/textures\//, "")}</span>
                </button>
              ))}
              {guiTextures.length === 0 && <div className="empty-inline small">No GUI textures in this pack.</div>}
            </div>
            <div className="models-count muted small">{guiTextures.length} GUI texture(s)</div>
          </div>
          <div className="card preview-card">
            {guiError && <div className="error-card">{guiError}</div>}
            {guiRel ? (
              <>
                <div className="editor-head">
                  <span className="mono ellipsis">{guiRel}</span>
                  {guiEntry && guiEntry.width ? (
                    <span className="badge badge-muted">
                      {guiEntry.width}×{guiEntry.height}
                    </span>
                  ) : null}
                </div>
                <div className="preview-stage preview-stage-free">
                  <canvas ref={guiCanvas} className="gui-canvas pixelated" />
                </div>
                <div className="gui-controls">
                  <label className="checkbox">
                    <input type="checkbox" checked={showVanilla} onChange={(e) => setShowVanilla(e.target.checked)} disabled={vanillaAvailable === false} />
                    <span>
                      Show vanilla underneath{vanillaAvailable === false ? " (download the vanilla library in Vanilla Library)" : ""}
                    </span>
                  </label>
                  <label className="field-inline grow">
                    <span className="small muted">Pack opacity {packAlpha}%</span>
                    <input type="range" min={0} max={100} value={packAlpha} onChange={(e) => setPackAlpha(Number(e.target.value))} />
                  </label>
                </div>
                <div className="muted small">
                  {guiHasVanilla
                    ? "The pack's sheet is drawn over the official vanilla texture at the same path; lower the opacity to see through."
                    : "No vanilla counterpart found for this path (it is a custom or renamed sheet), so only the pack's version is drawn."}
                </div>
              </>
            ) : (
              <div className="empty-inline grow-center">
                <Icon name="layout" size={22} />
                <span>Pick a GUI texture on the left to preview it, with or without the official vanilla sheet underneath.</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
