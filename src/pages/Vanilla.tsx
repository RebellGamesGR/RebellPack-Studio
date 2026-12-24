import { useEffect, useMemo, useRef, useState } from "react";
import { api, errText, fmtBytes, fmtNumber, type VanillaStatus } from "../api";
import { ContextMenuView, copyText, useContextMenu, type MenuItem } from "../components/ContextMenu";
import { Icon } from "../components/Icon";
import { useStudio } from "../store";

export default function Vanilla() {
  const { packDir, selectPack, run, confirm, addLog, setStatus, showToast, busy, refreshSummary } = useStudio();
  const [vstatus, setVStatus] = useState<VanillaStatus | null>(null);
  const [filter, setFilter] = useState("textures/");
  const [assets, setAssets] = useState<string[]>([]);
  const [selected, setSelected] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const [previewErr, setPreviewErr] = useState<string | null>(null);
  const [packFiles, setPackFiles] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const previewUrl = useRef<string | null>(null);
  const { menu, open: openMenu, close: closeMenu } = useContextMenu();

  useEffect(() => {
    api
      .vanillaStatus()
      .then(setVStatus)
      .catch(() => setVStatus(null));
  }, []);

  // refresh pack file list (used for the "in pack" marker)
  const refreshPackFiles = () => {
    if (!packDir) {
      setPackFiles(new Set());
      return;
    }
    api
      .listTextures(packDir)
      .then((list) => setPackFiles(new Set(list.map((t) => t.rel))))
      .catch(() => setPackFiles(new Set()));
  };
  useEffect(refreshPackFiles, [packDir]);

  // debounce the manifest filter
  useEffect(() => {
    setLoading(true);
    const id = window.setTimeout(() => {
      api
        .vanillaAssets(filter)
        .then((list) => setAssets(list))
        .catch(() => setAssets([]))
        .finally(() => setLoading(false));
    }, 250);
    return () => window.clearTimeout(id);
  }, [filter]);

  const shown = useMemo(() => assets.slice(0, 400), [assets]);

  const pick = async (entry: string) => {
    setSelected(entry);
    setPreviewErr(null);
    if (previewUrl.current) {
      URL.revokeObjectURL(previewUrl.current);
      previewUrl.current = null;
    }
    setPreview(null);
    if (!entry.toLowerCase().endsWith(".png")) {
      setPreviewErr("Not a PNG — no image preview.");
      return;
    }
    try {
      const b64 = await api.vanillaAssetB64(entry);
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: "image/png" }));
      previewUrl.current = url;
      setPreview(url);
    } catch (e) {
      setPreviewErr(errText(e));
    }
  };

  const download = async () => {
    const r = await run("Downloading vanilla 26.4 client…", async () => {
      addLog("Downloading the official Minecraft client jar from Mojang…", "cmd");
      return api.downloadVanilla();
    });
    if (r) {
      setVStatus(r);
      addLog(`Vanilla library ready: ${r.jarPath} (${fmtBytes(r.size)})`, "ok");
      showToast("Vanilla library downloaded", "ok");
      setStatus(`Vanilla ${r.version} library ready`);
    }
  };

  const override = async (entry: string = selected) => {
    if (!packDir || !entry) return;
    const ok = await confirm({
      title: "Override in pack",
      message: `Copy the vanilla file into your pack?\n\n${entry}\n\nIt will be added at the same path (plus its .mcmeta sidecar if the vanilla file has one). An existing file at that path is replaced.`,
      confirmLabel: "Override in pack",
      danger: true,
    });
    if (!ok) return;
    const res = await run("Overriding asset…", async () => api.vanillaOverride(packDir, entry));
    if (res) {
      addLog(`Vanilla override added: ${res.join(", ")}`, "ok");
      showToast(`Overrode ${res.length} file(s) in your pack`, "ok");
      setStatus(`Overrode ${entry}`);
      refreshPackFiles();
      await refreshSummary();
    }
  };

  const vanillaMenu = (a: string): MenuItem[] => {
    const name = a.split("/").pop() ?? a;
    const copy = (text: string, what: string) =>
      void copyText(text).then((ok) => showToast(ok ? `${what} copied` : `Could not copy the ${what.toLowerCase()}`, ok ? "ok" : "error"));
    return [
      { label: "View", icon: "eye", onClick: () => void pick(a) },
      {
        label: "Override in pack",
        icon: "download",
        disabled: !packDir || !vstatus?.available || busy,
        onClick: () => void override(a),
      },
      { sep: true },
      { label: "Copy asset path", icon: "file", onClick: () => copy(a, "Path") },
      { label: "Copy file name", icon: "file", onClick: () => copy(name, "Name") },
    ];
  };

  if (!packDir) {
    return (
      <div className="page">
        <div className="card hero-empty">
          <div className="hero-glyph">
            <Icon name="globe" size={40} />
          </div>
          <h2>Vanilla library</h2>
          <p>Select a resource pack first — then browse the official vanilla assets and override any of them in your pack.</p>
          <button className="btn btn-primary btn-lg" onClick={() => void selectPack()}>
            <Icon name="folder" size={18} /> Select pack folder
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="card">
        <div className="card-head">
          <div>
            <h3>Official vanilla {vstatus?.version ?? "26.4"} assets</h3>
            <p className="muted">
              The client jar is downloaded once from Mojang into the app data folder. Browse its {fmtNumber(11785)} asset
              paths and copy any file into your pack to start overriding it.
            </p>
          </div>
          <div className="head-actions">
            {vstatus?.available ? (
              <span className="badge badge-ok">
                <Icon name="check" size={12} /> Library ready · {fmtBytes(vstatus.size)}
              </span>
            ) : (
              <button className="btn btn-primary btn-sm" onClick={() => void download()} disabled={busy}>
                <Icon name="download" size={14} /> Download vanilla library
              </button>
            )}
          </div>
        </div>
        {!vstatus?.available && (
          <div className="banner-warn">
            <Icon name="alert" size={15} /> The library is not downloaded yet. Downloading fetches the official client jar
            (about 43 MB) from Mojang's servers; it is stored at {vstatus?.jarPath || "app data / vanilla"}.
          </div>
        )}
      </div>

      <div className="vanilla-layout">
        <div className="card vanilla-list-card">
          <div className="search-field">
            <Icon name="search" size={15} />
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter assets, e.g. textures/block or diamond"
              spellCheck={false}
            />
          </div>
          <div className="vanilla-count muted small">
            {loading ? "Searching…" : `${fmtNumber(assets.length)} path(s)${assets.length > 400 ? " — showing first 400" : ""}`}
          </div>
          <div className="vanilla-list">
            {shown.map((a) => (
              <button
                key={a}
                className={`vanilla-item ${selected === a ? "active" : ""}`}
                onClick={() => void pick(a)}
                onContextMenu={(ev) => {
                  void pick(a);
                  openMenu(ev, vanillaMenu(a));
                }}
                title={a}
              >
                <span className="mono ellipsis">{a.replace("assets/minecraft/", "")}</span>
                {packFiles.has(a) && <span className="badge badge-ok tiny-badge">in pack</span>}
              </button>
            ))}
            {!loading && shown.length === 0 && <div className="empty-inline small">No vanilla assets match.</div>}
          </div>
        </div>

        <div className="card vanilla-side">
          {selected ? (
            <>
              <div className="editor-head">
                <span className="mono ellipsis">{selected}</span>
              </div>
              <div className="vanilla-preview">
                {preview ? (
                  <img src={preview} alt={selected} className="pixelated" />
                ) : (
                  <div className="empty-inline small">{previewErr ?? "Select a PNG asset to preview it."}</div>
                )}
              </div>
              <div className="preview-facts muted small">
                {packFiles.has(selected) ? "Already in your pack — overriding replaces the pack's copy." : "Not in your pack yet."}
              </div>
              <button className="btn btn-primary" onClick={() => void override()} disabled={busy || !vstatus?.available}>
                <Icon name="download" size={15} /> Override in pack
              </button>
              {!vstatus?.available && <div className="muted small">Download the vanilla library first.</div>}
            </>
          ) : (
            <div className="empty-inline grow-center">
              <Icon name="globe" size={22} />
              <span>Pick a vanilla asset on the left to preview it and override it in your pack.</span>
            </div>
          )}
        </div>
      </div>
      <ContextMenuView menu={menu} onClose={closeMenu} />
    </div>
  );
}
