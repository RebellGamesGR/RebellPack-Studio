import { useEffect, useMemo, useRef, useState } from "react";
import { api, baseName, fmtNumber, type Issue } from "../api";
import { Icon } from "../components/Icon";
import { useStudio } from "../store";

type Filter = "all" | "error" | "warn" | "ok";

function IssueRow({ issue }: { issue: Issue }) {
  const icon = issue.level === "error" ? "alert" : issue.level === "warn" ? "alert" : "check";
  return (
    <div className={`issue-row issue-${issue.level}`}>
      <span className="issue-badge">
        <Icon name={icon} size={14} />
      </span>
      <span className="issue-text">{issue.message.replace(/^(ERROR|WARN|OK):\s*/, "")}</span>
    </div>
  );
}

export default function Validate() {
  const {
    packDir,
    validation,
    validationLoading,
    runValidate,
    confirm,
    run,
    addLog,
    refreshSummary,
    setStatus,
    showToast,
    busy,
    navigate,
    selectPack,
  } = useStudio();
  const [filter, setFilter] = useState<Filter>("all");
  const started = useRef(false);

  useEffect(() => {
    if (!started.current && packDir && !validation) {
      started.current = true;
      void runValidate();
    }
  }, [packDir, validation, runValidate]);

  const issues = useMemo(() => (validation ? validation.issues.filter((i) => i.level !== "summary") : []), [validation]);
  const okCount = issues.filter((i) => i.level === "ok").length;
  const shown = issues.filter((i) => filter === "all" || i.level === filter);

  const handleFix = async () => {
    if (!packDir) return;
    const ok = await confirm({
      title: "Auto-fix and validate",
      message:
        "A backup ZIP is created first.\n\nThe repair removes mismatched panorama files, legacy models/ and blockstates/ folders, and obsolete unicode font pages.\n\nContinue?",
      confirmLabel: "Backup & repair",
      danger: true,
    });
    if (!ok) return;
    const res = await run("Repairing pack…", async () => {
      addLog(`Repairing ${packDir} …`, "cmd");
      const r = await api.repairPack(packDir);
      if (r.backupPath) addLog(`Backup saved: ${r.backupPath}`, "info");
      addLog(`Removed ${r.removed.length} item(s)`, r.removed.length ? "warn" : "info");
      for (const item of r.removed.slice(0, 100)) addLog(`  − ${item}`);
      return r;
    });
    if (res) {
      showToast(res.removed.length ? `Removed ${res.removed.length} item(s)` : "Nothing needed repairing", "ok");
      await refreshSummary();
      setStatus("Repair finished — validating again");
      await runValidate();
    }
  };

  return (
    <div className="page">
      <div className="card">
        <div className="card-head">
          <div>
            <h3>Pack validator</h3>
            <p className="muted">
              {packDir ? (
                <>
                  Checking <strong>{baseName(packDir)}</strong> — pack.mcmeta, PNG decoding, JSON parsing, path naming, root files and panorama cubemap.
                </>
              ) : (
                "Select a pack folder to validate it."
              )}
            </p>
          </div>
          <div className="head-actions">
            {packDir && (
              <button className="btn btn-ghost" onClick={() => void handleFix()} disabled={busy}>
                <Icon name="hammer" size={16} /> Auto-fix
              </button>
            )}
            <button
              className="btn btn-primary"
              onClick={() => void runValidate()}
              disabled={!packDir || busy || validationLoading}
            >
              <Icon name="shield" size={16} /> {validationLoading ? "Validating…" : validation ? "Validate again" : "Validate pack"}
            </button>
          </div>
        </div>

        {!packDir && (
          <div className="empty-inline">
            <Icon name="folder" size={20} />
            <span>No pack selected.</span>
            <button className="btn btn-ghost btn-sm" onClick={() => void selectPack()}>
              Select pack
            </button>
          </div>
        )}

        {packDir && validation && (
          <>
            <div className={`summary-banner ${validation.errors > 0 ? "banner-err" : validation.warnings > 0 ? "banner-warn" : "banner-ok"}`}>
              <Icon name={validation.errors > 0 ? "alert" : validation.warnings > 0 ? "alert" : "check"} size={20} />
              <div>
                <strong>{validation.summary}</strong>
                <span>
                  {validation.errors > 0
                    ? "Fix the errors below, then validate again."
                    : validation.warnings > 0
                      ? "No blocking errors. Review the warnings before exporting."
                      : "This pack is healthy and ready to export."}
                </span>
              </div>
            </div>

            <div className="stat-grid stat-grid-sm">
              <div className="stat-card stat-err">
                <span className="stat-icon"><Icon name="alert" size={18} /></span>
                <div className="stat-copy"><div className="stat-label">Errors</div><div className="stat-value">{fmtNumber(validation.errors)}</div></div>
              </div>
              <div className="stat-card stat-warn">
                <span className="stat-icon"><Icon name="alert" size={18} /></span>
                <div className="stat-copy"><div className="stat-label">Warnings</div><div className="stat-value">{fmtNumber(validation.warnings)}</div></div>
              </div>
              <div className="stat-card stat-neutral">
                <span className="stat-icon"><Icon name="file" size={18} /></span>
                <div className="stat-copy"><div className="stat-label">Files scanned</div><div className="stat-value">{fmtNumber(validation.files)}</div></div>
              </div>
              <div className="stat-card stat-accent">
                <span className="stat-icon"><Icon name="image" size={18} /></span>
                <div className="stat-copy"><div className="stat-label">PNGs decoded</div><div className="stat-value">{fmtNumber(validation.pngs)}</div></div>
              </div>
            </div>

            <div className="filter-tabs">
              {(
                [
                  ["all", "All", issues.length],
                  ["error", "Errors", validation.errors],
                  ["warn", "Warnings", validation.warnings],
                  ["ok", "Passed", okCount],
                ] as [Filter, string, number][]
              ).map(([id, label, count]) => (
                <button key={id} className={`filter-tab ${filter === id ? "active" : ""}`} onClick={() => setFilter(id)}>
                  {label} <span className="filter-count">{count}</span>
                </button>
              ))}
            </div>

            <div className="issue-list">
              {shown.length === 0 ? (
                <div className="empty-inline">
                  <Icon name="check" size={18} />
                  <span>Nothing to show with this filter.</span>
                </div>
              ) : (
                shown.map((issue, idx) => <IssueRow key={`${idx}-${issue.message}`} issue={issue} />)
              )}
            </div>

            {validation.errors === 0 && (
              <div className="card-foot-actions">
                <button className="btn btn-primary btn-sm" onClick={() => navigate("workflow")}>
                  <Icon name="download" size={14} /> Continue to Export
                </button>
              </div>
            )}
          </>
        )}

        {packDir && !validation && validationLoading && (
          <div className="empty-inline">
            <span className="spinner" />
            <span>Validating {baseName(packDir)} — decoding every PNG…</span>
          </div>
        )}
      </div>
    </div>
  );
}
