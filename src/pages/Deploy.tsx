import { useEffect, useMemo, useRef, useState } from "react";
import { api, errText, joinPath, pickFolder, pickPng, type LauncherTarget, type PackMetaInfo } from "../api";
import { Icon } from "../components/Icon";
import { useStudio } from "../store";

export default function Deploy() {
  const { packDir, selectPack, run, addLog, setStatus, showToast, busy, refreshSummary, config, updateConfig } = useStudio();
  const [targets, setTargets] = useState<LauncherTarget[]>([]);
  const [customDir, setCustomDir] = useState("");
  const [selected, setSelected] = useState("");
  const [installed, setInstalled] = useState<string | null>(null);
  const [detectError, setDetectError] = useState<string | null>(null);

  const [meta, setMeta] = useState<PackMetaInfo | null>(null);
  const [description, setDescription] = useState("");
  const [minFormat, setMinFormat] = useState("1");
  const [maxFormat, setMaxFormat] = useState("");
  const [iconUrl, setIconUrl] = useState<string | null>(null);
  const iconUrlRef = useRef<string | null>(null);

  useEffect(() => {
    api
      .detectLaunchers()
      .then((t) => {
        setTargets(t);
        setDetectError(null);
        const saved = config?.custom_resourcepacks || "";
        if (saved) setCustomDir(saved);
        setSelected((prev) => prev || saved || (t.length ? t[0].resourcepacks : ""));
      })
      .catch((e) => setDetectError(errText(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // a remembered custom folder from the config (set before/after detection finishes)
  useEffect(() => {
    if (config?.custom_resourcepacks && !customDir) {
      setCustomDir(config.custom_resourcepacks);
      setSelected((prev) => prev || config.custom_resourcepacks);
    }
  }, [config, customDir]);

  const targetList: LauncherTarget[] = useMemo(() => {
    const list = [...targets];
    if (customDir && !list.some((t) => t.resourcepacks.toLowerCase() === customDir.toLowerCase())) {
      list.push({ id: "custom", label: "Custom folder", resourcepacks: customDir, exists: true, kind: "custom" });
    }
    return list;
  }, [targets, customDir]);

  const locateFolder = async () => {
    const dir = await pickFolder("Choose a resourcepacks folder, a game folder, or a Prism/instance folder");
    if (!dir) return;
    try {
      const rp = await api.resolveResourcepacks(dir);
      setCustomDir(rp);
      updateConfig({ custom_resourcepacks: rp });
      setSelected(rp);
      addLog(`Deploy target located: ${dir} → ${rp}`, "cmd");
      showToast("Custom deploy folder set", "ok");
      setStatus(`Deploy target: ${rp}`);
    } catch (e) {
      showToast(errText(e), "error");
    }
  };

  useEffect(() => {
    setInstalled(null);
    if (!packDir) {
      setMeta(null);
      return;
    }
    api
      .readPackMeta(packDir)
      .then((m) => {
        setMeta(m);
        setDescription(m.description || "");
        setMinFormat(String(m.minFormat ?? m.packFormat ?? 97));
        setMaxFormat(m.maxFormat != null ? String(m.maxFormat) : "");
      })
      .catch(() => setMeta(null));
    api
      .loadTexture(joinPath(packDir, "pack.png"))
      .then((t) => {
        if (iconUrlRef.current) URL.revokeObjectURL(iconUrlRef.current);
        const bytes = Uint8Array.from(atob(t.b64), (c) => c.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([bytes], { type: "image/png" }));
        iconUrlRef.current = url;
        setIconUrl(`${url}#${Date.now()}`);
      })
      .catch(() => setIconUrl(null));
  }, [packDir]);

  const exportAndInstall = async () => {
    if (!packDir || !selected) return;
    const res = await run("Exporting and installing pack…", async () => {
      addLog(`Exporting ${packDir} …`, "cmd");
      const exp = await api.exportPack(packDir);
      addLog(`Exported ${exp.files} files → ${exp.zipPath}`, "ok");
      const dest = await api.deployPack(selected, exp.zipPath);
      addLog(`Installed to ${dest}`, "ok");
      return dest;
    });
    if (res) {
      setInstalled(res);
      showToast("Pack installed into resourcepacks", "ok");
      setStatus(`Installed: ${res}`);
    }
  };

  const saveMeta = async () => {
    if (!packDir) return;
    const min = parseInt(minFormat, 10);
    const max = maxFormat.trim() === "" ? null : parseInt(maxFormat, 10);
    if (!Number.isFinite(min) || min < 1) {
      showToast("Minimum format must be a positive number", "error");
      return;
    }
    if (max !== null && (!Number.isFinite(max) || max < min)) {
      showToast("Maximum format must be a number ≥ the minimum", "error");
      return;
    }
    const res = await run("Saving pack.mcmeta…", async () => api.writePackMeta(packDir, description, min, max));
    if (res) {
      addLog(`pack.mcmeta written (min ${min}${max !== null ? `, max ${max}` : ""})`, "ok");
      showToast("pack.mcmeta saved", "ok");
      setStatus("pack.mcmeta saved");
      const m = await api.readPackMeta(packDir).catch(() => null);
      if (m) setMeta(m);
      refreshSummary();
    }
  };

  const pickIcon = async () => {
    if (!packDir) return;
    const file = await pickPng("Choose a pack icon image");
    if (!file) return;
    const res = await run("Setting pack icon…", async () => api.setPackIcon(packDir, file));
    if (res) {
      addLog(`pack.png updated from ${file} (resized to 128×128)`, "ok");
      showToast("Pack icon updated", "ok");
      try {
        const t = await api.loadTexture(joinPath(packDir, "pack.png"));
        const bytes = Uint8Array.from(atob(t.b64), (c) => c.charCodeAt(0));
        if (iconUrlRef.current) URL.revokeObjectURL(iconUrlRef.current);
        const url = URL.createObjectURL(new Blob([bytes], { type: "image/png" }));
        iconUrlRef.current = url;
        setIconUrl(`${url}#${Date.now()}`);
      } catch {
        /* ignore */
      }
    }
  };

  if (!packDir) {
    return (
      <div className="page">
        <div className="card hero-empty">
          <div className="hero-glyph">
            <Icon name="send" size={40} />
          </div>
          <h2>Deploy & pack info</h2>
          <p>Select a resource pack to install it into a launcher's resourcepacks folder and edit its pack.mcmeta and icon.</p>
          <button className="btn btn-primary btn-lg" onClick={() => void selectPack()}>
            <Icon name="folder" size={18} /> Select pack folder
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="deploy-grid">
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Deploy to a launcher</h3>
              <p className="muted">
                Exports a clean ZIP of your pack and copies it into the <span className="mono">resourcepacks</span> folder
                of the instance you pick. Instances are detected from your launchers on this machine — or point at your own
                instance, game or resourcepacks folder with <strong>Locate folder…</strong>.
              </p>
            </div>
          </div>
          {detectError && <div className="error-card">{detectError}</div>}
          {targetList.length === 0 ? (
            <div className="empty-inline small">
              <Icon name="info" size={15} /> No launcher folders were found automatically. Use "Locate folder…" to point at
              your launcher instance or resourcepacks folder.
            </div>
          ) : (
            <div className="launcher-list">
              {targetList.map((t) => (
                <label key={t.id} className={`launcher-row ${selected === t.resourcepacks ? "active" : ""}`}>
                  <input
                    type="radio"
                    name="launcher"
                    checked={selected === t.resourcepacks}
                    onChange={() => setSelected(t.resourcepacks)}
                  />
                  <span className="launcher-copy">
                    <span className="launcher-label">
                      {t.label}{" "}
                      <span className={`badge ${t.exists ? "badge-ok" : "badge-muted"}`}>
                        {t.exists ? "ready" : "will be created"}
                      </span>
                    </span>
                    <span className="mono small muted ellipsis">{t.resourcepacks}</span>
                  </span>
                </label>
              ))}
            </div>
          )}
          <div className="toolbar-row">
            <button className="btn btn-primary" onClick={() => void exportAndInstall()} disabled={busy || !selected}>
              <Icon name="send" size={15} /> Export & install
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => void locateFolder()} disabled={busy} title="Pick any Prism/MultiMC instance folder, game folder or resourcepacks folder yourself">
              <Icon name="folder" size={14} /> Locate folder…
            </button>
            {installed && (
              <button className="btn btn-ghost btn-sm" onClick={() => void api.openPath(installed, true).catch(() => undefined)}>
                <Icon name="external" size={14} /> Reveal in folder
              </button>
            )}
          </div>
          {installed && (
            <div className="banner-ok">
              <Icon name="check" size={15} /> Installed: <span className="mono">{installed}</span>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <h3>Pack info</h3>
              <p className="muted">Edit pack.mcmeta and the 128×128 pack.png icon shown in the game's pack list.</p>
            </div>
          </div>
          <div className="form-grid">
            <label className="field">
              <span className="field-label">Description</span>
              <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Shown in the in-game pack list" />
            </label>
            <div className="field-row">
              <label className="field">
                <span className="field-label">Min format</span>
                <input value={minFormat} onChange={(e) => setMinFormat(e.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric" />
              </label>
              <label className="field">
                <span className="field-label">Max format (optional)</span>
                <input value={maxFormat} onChange={(e) => setMaxFormat(e.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric" />
              </label>
            </div>
          </div>
          <div className="toolbar-row">
            <button className="btn btn-primary btn-sm" onClick={() => void saveMeta()} disabled={busy}>
              <Icon name="save" size={14} /> Save pack.mcmeta
            </button>
            {meta?.packFormat != null && (
              <span className="muted small">Existing legacy pack_format: {meta.packFormat}</span>
            )}
          </div>
          <div className="pack-icon-row">
            <div className="pack-icon-preview">
              {iconUrl ? <img src={iconUrl} alt="pack.png" className="pixelated" /> : <Icon name="image" size={28} />}
            </div>
            <div className="pack-icon-copy">
              <div className="field-label">pack.png icon</div>
              <div className="muted small">{meta?.hasIcon ? "Current icon from the pack." : "The pack has no pack.png yet."}</div>
              <button className="btn btn-ghost btn-sm" onClick={() => void pickIcon()} disabled={busy}>
                <Icon name="image" size={14} /> Choose image…
              </button>
            </div>
          </div>
          {meta && meta.raw && (
            <details className="meta-raw">
              <summary className="muted small">Current pack.mcmeta</summary>
              <pre className="mono small">{meta.raw}</pre>
            </details>
          )}
        </div>
      </div>
    </div>
  );
}
