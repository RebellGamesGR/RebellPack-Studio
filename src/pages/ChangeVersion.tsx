import { useEffect, useState } from "react";
import {
  LATEST_MAX_FORMAT,
  LATEST_MIN_FORMAT,
  api,
  baseName,
  type PackMetaInfo,
} from "../api";
import { Icon } from "../components/Icon";
import { useStudio } from "../store";

export default function ChangeVersion() {
  const {
    packDir,
    summary,
    selectPack,
    startJob,
    run,
    addLog,
    setStatus,
    showToast,
    refreshSummary,
    completeJob,
    navigate,
    busy,
  } = useStudio();
  const [meta, setMeta] = useState<PackMetaInfo | null>(null);
  const [legacy, setLegacy] = useState<boolean | null>(null);
  const [updating, setUpdating] = useState(false);

  const load = async (dir: string) => {
    try {
      const [m, l] = await Promise.all([api.readPackMeta(dir), api.isLegacyPack(dir)]);
      setMeta(m);
      setLegacy(l);
    } catch {
      setMeta(null);
      setLegacy(null);
    }
  };

  useEffect(() => {
    if (!packDir) {
      setMeta(null);
      setLegacy(null);
      return;
    }
    void load(packDir);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packDir]);

  if (!packDir) {
    return (
      <div className="page">
        <div className="card hero-empty">
          <div className="hero-glyph">
            <Icon name="sliders" size={40} />
          </div>
          <h2>Change a pack's version</h2>
          <p>Select a pack folder to see its version and update it to the current 26.x format.</p>
          <button className="btn btn-primary btn-lg" onClick={() => void selectPack()}>
            <Icon name="folder" size={18} /> Select pack folder
          </button>
        </div>
      </div>
    );
  }

  const isCurrent =
    meta !== null &&
    meta.minFormat === LATEST_MIN_FORMAT &&
    (meta.maxFormat === LATEST_MAX_FORMAT || meta.maxFormat === null);

  const updateFormat = async () => {
    if (!meta) return;
    setUpdating(true);
    const ok = await run("Updating pack format…", async () => {
      await api.writePackMeta(packDir, meta.description, LATEST_MIN_FORMAT, LATEST_MAX_FORMAT);
      addLog(`pack.mcmeta updated to format ${LATEST_MIN_FORMAT}–${LATEST_MAX_FORMAT}`, "ok");
      return true;
    });
    setUpdating(false);
    if (!ok) return;
    await load(packDir);
    await refreshSummary();
    setStatus(`Version updated — format ${LATEST_MIN_FORMAT}–${LATEST_MAX_FORMAT}`);
    showToast("Pack version updated to 26.x latest", "ok");
    completeJob({
      title: "Version updated",
      message: `“${baseName(packDir)}” now targets pack format ${LATEST_MIN_FORMAT}–${LATEST_MAX_FORMAT}.`,
      actions: [
        { label: "Open the editors", run: () => navigate("textures") },
        { label: "Validate", run: () => startJob("validate") },
        { label: "Export & deploy", primary: true, run: () => navigate("deploy") },
      ],
    });
  };

  return (
    <div className="page">
      {legacy === null && <div className="card muted">Reading pack.mcmeta…</div>}

      {legacy === true && (
        <div className="card">
          <div className="card-head">
            <div>
              <h3>This is an older pack</h3>
              <p className="muted">
                “{baseName(packDir)}” uses the pre-1.13 layout (textures/blocks, untouched models) — changing its format
                numbers alone is not enough. It needs a migration, which converts it into a modern 26.x pack in a new
                folder. The original is never changed.
              </p>
            </div>
          </div>
          <div className="banner-warn small">
            <Icon name="alert" size={14} /> Legacy layout detected{meta?.packFormat != null ? ` (pack_format ${meta.packFormat})` : ""}.
          </div>
          <div className="card-foot-actions">
            <button className="btn btn-primary" onClick={() => startJob("migrate")}>
              <Icon name="workflow" size={16} /> Migrate to 26.x
            </button>
          </div>
        </div>
      )}

      {legacy === false && meta !== null && (
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Pack version</h3>
              <p className="muted">
                “{baseName(packDir)}” is in the modern 26.x layout. Updating rewrites <span className="mono">pack.mcmeta</span>{" "}
                only — textures, models and item definitions are already in the right layout.
              </p>
            </div>
            <span className={`badge ${isCurrent ? "badge-ok" : "badge-warn"}`}>{isCurrent ? "Up to date" : "Older format"}</span>
          </div>
          <div className="form-grid">
            <div className="field">
              <span className="field-label">Current format</span>
              <div className="field-value mono">
                {meta.minFormat != null ? `${meta.minFormat}` : meta.packFormat ?? "?"}
                {meta.maxFormat != null ? ` – ${meta.maxFormat}` : ""}
                {meta.minFormat == null && meta.packFormat != null ? " (legacy pack_format)" : ""}
              </div>
            </div>
            <div className="field">
              <span className="field-label">Target · latest 26.x</span>
              <div className="field-value mono">
                {LATEST_MIN_FORMAT} – {LATEST_MAX_FORMAT}
              </div>
            </div>
            <div className="field">
              <span className="field-label">Description</span>
              <div className="field-value">{meta.description || <span className="muted">(empty)</span>}</div>
            </div>
            <div className="field">
              <span className="field-label">Pack health</span>
              <div className="field-value">
                {summary ? `${summary.errors} error(s), ${summary.warnings} warning(s)` : "…"}
              </div>
            </div>
          </div>
          {!isCurrent && (
            <div className="card-foot-actions">
              <button className="btn btn-primary" onClick={() => void updateFormat()} disabled={busy || updating}>
                <Icon name="sliders" size={16} /> Update format to {LATEST_MIN_FORMAT}–{LATEST_MAX_FORMAT}
              </button>
            </div>
          )}
          {isCurrent && (
            <div className="result-line">
              <Icon name="check" size={15} />
              <span>This pack already targets the latest 26.x format — nothing to change.</span>
            </div>
          )}
        </div>
      )}

      <div className="card">
        <div className="card-head">
          <div>
            <h3>Other version targets</h3>
            <p className="muted">
              Migration to older target versions (1.8, 1.12, 1.16 …) is planned for a later update. Today the studio
              migrates 1.12 packs to 26.x and updates modern packs' format numbers.
            </p>
          </div>
        </div>
        <div className="muted small">
          Need to change description, icon or format numbers by hand? That lives in{" "}
          <button className="link-btn" onClick={() => navigate("deploy")}>
            Deploy &amp; Pack Info
          </button>
          .
        </div>
      </div>
    </div>
  );
}
