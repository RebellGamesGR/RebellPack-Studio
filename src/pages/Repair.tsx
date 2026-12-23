import { useEffect, useState } from "react";
import { api, baseName, errText, fmtNumber, pickFolder, type DiffResult, type RepairResult } from "../api";
import { Icon } from "../components/Icon";
import { useStudio } from "../store";

const BLOCKBENCH_URL = "https://www.blockbench.net/downloads";

export default function Repair() {
  const { packDir, confirm, run, addLog, refreshSummary, runValidate, setStatus, showToast, busy } = useStudio();
  const [repairResult, setRepairResult] = useState<RepairResult | null>(null);
  const [oldDir, setOldDir] = useState("");
  const [newDir, setNewDir] = useState("");
  const [diffResult, setDiffResult] = useState<DiffResult | null>(null);
  const [bbPath, setBbPath] = useState<string | null>(null);

  useEffect(() => {
    api.findBlockbench().then(setBbPath).catch(() => setBbPath(null));
  }, []);

  const handleRepair = async () => {
    if (!packDir) {
      showToast("Select a pack folder first", "error");
      return;
    }
    const ok = await confirm({
      title: "One-click repair",
      message:
        `A backup ZIP will be created first next to ${baseName(packDir)}.\n\nThen this will remove:\n• mismatched panorama files\n• legacy models/ and blockstates/ folders\n• obsolete unicode font pages\n\nContinue?`,
      confirmLabel: "Backup & repair",
      danger: true,
    });
    if (!ok) return;
    const res = await run("Repairing pack…", async () => {
      addLog(`Repairing ${packDir} …`, "cmd");
      const r = await api.repairPack(packDir);
      if (r.backupPath) addLog(`Backup saved: ${r.backupPath}`, "info");
      addLog(`Removed ${r.removed.length} item(s)`, r.removed.length ? "warn" : "info");
      for (const item of r.removed) addLog(`  − ${item}`);
      return r;
    });
    if (res) {
      setRepairResult(res);
      showToast(res.removed.length ? `Removed ${res.removed.length} item(s)` : "Nothing needed repairing", "ok");
      await refreshSummary();
      setStatus("Repair finished");
      await runValidate();
    }
  };

  const handleCompare = async () => {
    if (!oldDir || !newDir) {
      const missingOld = !oldDir;
      const picked = await pickFolder(missingOld ? "Select the old pack" : "Select the new pack");
      if (!picked) return;
      if (missingOld) setOldDir(picked);
      else setNewDir(picked);
      return;
    }
    const res = await run("Comparing packs…", async () => {
      addLog(`Comparing ${baseName(oldDir)} → ${baseName(newDir)} …`, "cmd");
      const r = await api.diffPacks(oldDir, newDir);
      addLog(`Old: ${r.oldFiles} files · New: ${r.newFiles} files · Added: ${r.addedCount} · Removed: ${r.removedCount}`, "info");
      return r;
    });
    if (res) setDiffResult(res);
  };

  const handleBlockbench = async () => {
    try {
      const path = await api.launchBlockbench();
      addLog(`Launched Blockbench: ${path}`, "ok");
      showToast("Blockbench launched", "ok");
    } catch (e) {
      const msg = errText(e);
      const ok = await confirm({
        title: "Blockbench not found",
        message: `${msg}\n\nOpen the Blockbench download page in your browser?`,
        confirmLabel: "Open download page",
      });
      if (ok) api.openUrl(BLOCKBENCH_URL).catch(() => undefined);
    }
  };

  return (
    <div className="page">
      <div className="card">
        <div className="card-head">
          <div>
            <h3>One-click repair</h3>
            <p className="muted">
              A backup ZIP is always created first. Repair removes mismatched panorama files, legacy models/ and
              blockstates/ folders, and obsolete unicode font pages, then validates the pack again.
            </p>
          </div>
          <div className="head-actions">
            <button className="btn btn-primary" onClick={() => void handleRepair()} disabled={busy || !packDir}>
              <Icon name="hammer" size={16} /> Repair current pack
            </button>
          </div>
        </div>
        {!packDir && (
          <div className="empty-inline">
            <Icon name="folder" size={18} /> Select a pack from the top bar to enable repair.
          </div>
        )}
        {repairResult && (
          <div className="result-block">
            {repairResult.backupPath && (
              <div className="result-line">
                <Icon name="archive" size={15} />
                <span className="muted">Backup saved:</span>
                <span className="mono grow">{repairResult.backupPath}</span>
                <button className="btn btn-ghost btn-sm" onClick={() => api.openPath(repairResult.backupPath as string, true).catch(() => undefined)}>
                  Reveal
                </button>
              </div>
            )}
            <div className="result-line">
              <Icon name="check" size={15} />
              <span>
                Removed <strong>{repairResult.removed.length}</strong> item(s)
              </span>
            </div>
            {repairResult.removed.length > 0 && (
              <div className="removed-list">
                {repairResult.removed.map((r) => (
                  <div key={r} className="mono">
                    − {r}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-head">
          <div>
            <h3>Asset diff</h3>
            <p className="muted">Compare two pack versions to see exactly which assets were added or removed.</p>
          </div>
        </div>
        <div className="diff-pickers">
          <div className="diff-pick">
            <span className="field-label">Old pack</span>
            <div className="path-field">
              <span className={`path-value ${oldDir ? "" : "placeholder"}`} title={oldDir}>
                {oldDir || "No pack selected"}
              </span>
              <button className="btn btn-ghost btn-sm" onClick={async () => { const d = await pickFolder("Select the old pack"); if (d) { setOldDir(d); setDiffResult(null); } }}>
                <Icon name="folder" size={14} /> Choose
              </button>
            </div>
          </div>
          <div className="diff-pick">
            <span className="field-label">New pack</span>
            <div className="path-field">
              <span className={`path-value ${newDir ? "" : "placeholder"}`} title={newDir}>
                {newDir || "No pack selected"}
              </span>
              <button className="btn btn-ghost btn-sm" onClick={async () => { const d = await pickFolder("Select the new pack"); if (d) { setNewDir(d); setDiffResult(null); } }}>
                <Icon name="folder" size={14} /> Choose
              </button>
            </div>
          </div>
          <button className="btn btn-primary" onClick={() => void handleCompare()} disabled={busy || !oldDir || !newDir}>
            <Icon name="sliders" size={16} /> Compare packs
          </button>
        </div>

        {diffResult && (
          <div className="result-block">
            <div className="mini-stats">
              <div className="mini-stat"><span className="mini-stat-value">{fmtNumber(diffResult.oldFiles)}</span><span className="mini-stat-label">Old files</span></div>
              <div className="mini-stat"><span className="mini-stat-value">{fmtNumber(diffResult.newFiles)}</span><span className="mini-stat-label">New files</span></div>
              <div className="mini-stat"><span className="mini-stat-value up">+{fmtNumber(diffResult.addedCount)}</span><span className="mini-stat-label">Added</span></div>
              <div className="mini-stat"><span className="mini-stat-value down">−{fmtNumber(diffResult.removedCount)}</span><span className="mini-stat-label">Removed</span></div>
            </div>
            {diffResult.truncated && (
              <p className="muted small">Lists are capped at 2,000 entries each — counts above are complete.</p>
            )}
            <div className="diff-columns">
              <div className="diff-col">
                <h4><span className="dot dot-down" /> Removed ({diffResult.removedCount})</h4>
                <div className="diff-list">
                  {diffResult.removed.length === 0 ? (
                    <span className="muted small">Nothing removed.</span>
                  ) : (
                    diffResult.removed.slice(0, 500).map((r) => <div key={r} className="mono small">{r}</div>)
                  )}
                </div>
              </div>
              <div className="diff-col">
                <h4><span className="dot dot-up" /> Added ({diffResult.addedCount})</h4>
                <div className="diff-list">
                  {diffResult.added.length === 0 ? (
                    <span className="muted small">Nothing added.</span>
                  ) : (
                    diffResult.added.slice(0, 500).map((r) => <div key={r} className="mono small">{r}</div>)
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-head">
          <div>
            <h3>Blockbench</h3>
            <p className="muted">Open Blockbench alongside the studio to edit models and textures visually.</p>
          </div>
          <div className="head-actions">
            <button className="btn btn-ghost" onClick={() => void handleBlockbench()}>
              <Icon name="play" size={16} /> Launch Blockbench
            </button>
            <button className="btn btn-ghost" onClick={() => api.openUrl(BLOCKBENCH_URL).catch(() => undefined)}>
              <Icon name="external" size={16} /> Download page
            </button>
          </div>
        </div>
        <div className="result-line">
          {bbPath ? (
            <>
              <Icon name="check" size={15} />
              <span className="muted">Installed at</span>
              <span className="mono">{bbPath}</span>
            </>
          ) : (
            <>
              <Icon name="info" size={15} />
              <span className="muted">Blockbench was not found on this computer — launch will offer to open the download page.</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
