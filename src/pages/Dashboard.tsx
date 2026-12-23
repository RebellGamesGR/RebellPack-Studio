import { api, baseName, fmtBytes, fmtNumber } from "../api";
import { Icon, type IconName } from "../components/Icon";
import { LogPanel } from "../components/LogPanel";
import { Stepper, defaultSteps } from "../components/Stepper";
import { useStudio } from "../store";

function StatCard({
  label,
  value,
  icon,
  tone = "neutral",
}: {
  label: string;
  value: string;
  icon: IconName;
  tone?: "neutral" | "ok" | "warn" | "err" | "accent";
}) {
  return (
    <div className={`stat-card stat-${tone}`}>
      <span className="stat-icon">
        <Icon name={icon} size={18} />
      </span>
      <div className="stat-copy">
        <div className="stat-label">{label}</div>
        <div className="stat-value">{value}</div>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const {
    packDir,
    summary,
    summaryLoading,
    validation,
    validationLoading,
    selectPack,
    navigate,
    runValidate,
    run,
    confirm,
    addLog,
    setStatus,
    showToast,
    log,
    clearLog,
    busy,
  } = useStudio();

  const hasPack = Boolean(packDir) && Boolean(summary?.exists);
  const validatedClean = validation ? validation.errors === 0 : false;
  const steps = defaultSteps({ hasPack, validatedClean });

  const handleValidate = async () => {
    await runValidate();
    navigate("validate");
  };

  const handleExport = async () => {
    if (!packDir) return;
    const ok = await confirm({
      title: "Export pack",
      message: `Build a clean installable ZIP from “${baseName(packDir)}”?\n\nIt will be saved next to the pack as ${baseName(packDir)}_export.zip.`,
      confirmLabel: "Export ZIP",
    });
    if (!ok) return;
    const res = await run("Exporting pack…", async () => {
      const r = await api.exportPack(packDir);
      addLog(`Exported ${r.files} files → ${r.zipPath}`, "ok");
      setStatus(`Exported: ${r.zipPath}`);
      return r;
    });
    if (res) {
      showToast(`Exported ${fmtNumber(res.files)} files as a ZIP`, "ok");
      api.openPath(res.zipPath, true).catch(() => undefined);
    }
  };

  return (
    <div className="page">
      {!packDir ? (
        <div className="card hero-empty">
          <div className="hero-glyph">
            <Icon name="cube" size={44} />
          </div>
          <h2>Choose a resource pack to begin</h2>
          <p>
            Point RebellPack Studio at a pack folder — a legacy 1.12 pack, a migrated 26.x pack or a fresh
            template. Everything in the studio works on the pack you select here.
          </p>
          <button className="btn btn-primary btn-lg" onClick={() => void selectPack()}>
            <Icon name="folder" size={18} /> Select pack folder
          </button>
          <div className="hero-features">
            <div className="hero-feature">
              <Icon name="workflow" size={18} />
              <strong>Migrate</strong>
              <span>Port 1.12 packs to the 26.x layout with a full report.</span>
            </div>
            <div className="hero-feature">
              <Icon name="shield" size={18} />
              <strong>Validate &amp; repair</strong>
              <span>PNG, JSON, metadata, naming and panorama checks.</span>
            </div>
            <div className="hero-feature">
              <Icon name="download" size={18} />
              <strong>Export</strong>
              <span>Clean, installable ZIP builds in one click.</span>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="card pack-header">
            <div className="pack-header-main">
              <div className="pack-avatar">
                <Icon name="folder" size={22} />
              </div>
              <div className="pack-header-copy">
                <div className="pack-name-row">
                  <h2>{summary?.name || baseName(packDir)}</h2>
                  {summary && (
                    <span className={`badge ${summary.errors > 0 ? "badge-err" : summary.warnings > 0 ? "badge-warn" : "badge-ok"}`}>
                      <Icon name={summary.errors > 0 ? "alert" : summary.warnings > 0 ? "alert" : "check"} size={13} />
                      {summary.errors > 0 ? "Needs attention" : summary.warnings > 0 ? "Warnings" : "Healthy"}
                    </span>
                  )}
                </div>
                <div className="pack-path" title={packDir}>
                  {packDir}
                </div>
              </div>
            </div>
            <div className="pack-header-actions">
              <button className="btn btn-ghost" onClick={() => void selectPack()} disabled={busy}>
                <Icon name="folder" size={16} /> Change pack
              </button>
              <button className="btn btn-primary" onClick={() => void handleValidate()} disabled={validationLoading || busy}>
                <Icon name="shield" size={16} /> {validationLoading ? "Validating…" : "Validate now"}
              </button>
            </div>
          </div>

          <div className="stat-grid">
            <StatCard label="Files" value={summaryLoading ? "…" : fmtNumber(summary?.files ?? 0)} icon="file" tone="neutral" />
            <StatCard label="PNG textures" value={summaryLoading ? "…" : fmtNumber(summary?.pngs ?? 0)} icon="image" tone="accent" />
            <StatCard label="Pack size" value={summaryLoading ? "…" : fmtBytes(summary?.sizeBytes ?? 0)} icon="archive" tone="neutral" />
            <StatCard label="Errors" value={summaryLoading ? "…" : fmtNumber(summary?.errors ?? 0)} icon="alert" tone={(summary?.errors ?? 0) > 0 ? "err" : "ok"} />
            <StatCard label="Warnings" value={summaryLoading ? "…" : fmtNumber(summary?.warnings ?? 0)} icon="alert" tone={(summary?.warnings ?? 0) > 0 ? "warn" : "ok"} />
          </div>

          <div className="card">
            <div className="card-head">
              <div>
                <h3>Workflow</h3>
                <p className="muted">Follow the steps in order — each one opens the matching tool.</p>
              </div>
            </div>
            <Stepper steps={steps} onStep={(p) => navigate(p)} />
          </div>

          <div className="dash-cols">
            <div className="card health-card">
              <div className="card-head">
                <div>
                  <h3>Pack health</h3>
                  <p className="muted">{summaryLoading ? "Analysing pack…" : summary?.hint}</p>
                </div>
              </div>
              <div className="health-bars">
                <div className="health-row">
                  <span className="health-label">
                    <Icon name="check" size={14} /> Passed checks
                  </span>
                  <div className="bar">
                    <div
                      className="bar-fill bar-ok"
                      style={{ width: `${summary && summary.files > 0 ? Math.min(100, Math.round((Math.max(0, summary.files - summary.errors) / summary.files) * 100)) : 0}%` }}
                    />
                  </div>
                </div>
                <div className="health-row">
                  <span className="health-label">
                    <Icon name="alert" size={14} /> Warnings
                  </span>
                  <div className="bar">
                    <div className="bar-fill bar-warn" style={{ width: `${summary && summary.warnings > 0 ? Math.min(100, summary.warnings * 25) : 0}%` }} />
                  </div>
                </div>
                <div className="health-row">
                  <span className="health-label">
                    <Icon name="close" size={14} /> Errors
                  </span>
                  <div className="bar">
                    <div className="bar-fill bar-err" style={{ width: `${summary && summary.errors > 0 ? Math.min(100, Math.max(8, summary.errors * 12)) : 0}%` }} />
                  </div>
                </div>
              </div>
              <div className="health-actions">
                <button className="btn btn-ghost" onClick={() => void handleValidate()} disabled={busy || validationLoading}>
                  <Icon name="shield" size={16} /> {validationLoading ? "Validating…" : "Run validation"}
                </button>
                <button className="btn btn-ghost" onClick={() => navigate("repair")} disabled={busy}>
                  <Icon name="hammer" size={16} /> Repair tools
                </button>
                <button className="btn btn-ghost" onClick={() => void handleExport()} disabled={busy}>
                  <Icon name="download" size={16} /> Export ZIP
                </button>
                <button className="btn btn-ghost" onClick={() => api.openPath(packDir).catch((e) => showToast(String(e), "error"))} disabled={busy}>
                  <Icon name="external" size={16} /> Open folder
                </button>
              </div>
            </div>
            <div className="card log-card">
              <LogPanel lines={log} onClear={clearLog} title="Recent activity" />
            </div>
          </div>
        </>
      )}
      {!packDir && (
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Workflow</h3>
              <p className="muted">Once a pack is selected, the steps light up as you go.</p>
            </div>
          </div>
          <Stepper steps={steps} onStep={(p) => navigate(p)} />
        </div>
      )}
    </div>
  );
}
