import { useEffect, useRef, useState } from "react";
import { api, baseName, errText, fmtBytes, type BackupEntry } from "../api";
import { Icon } from "../components/Icon";
import { useStudio } from "../store";

export default function Backups() {
  const { packDir, confirm, run, addLog, setStatus, showToast, selectPack, busy } = useStudio();
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [restored, setRestored] = useState<string | null>(null);
  const loadedFor = useRef("");

  const load = (dir: string) => {
    setLoading(true);
    setError(null);
    api
      .listBackups(dir)
      .then((list) => setBackups(list))
      .catch((e) => setError(errText(e)))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (packDir && loadedFor.current !== packDir) {
      loadedFor.current = packDir;
      setBackups([]);
      setRestored(null);
      load(packDir);
    }
    if (!packDir) {
      loadedFor.current = "";
      setBackups([]);
    }
  }, [packDir]);

  const handleRestore = async (entry: BackupEntry) => {
    const ok = await confirm({
      title: "Restore backup",
      message: `Extract “${entry.name}” into a NEW folder next to ${baseName(packDir)}?\n\nThe current pack is never overwritten.`,
      confirmLabel: "Restore to new folder",
    });
    if (!ok) return;
    const dest = await run("Restoring backup…", async () => {
      addLog(`Restoring ${entry.name} …`, "cmd");
      const d = await api.restoreBackup(entry.path, packDir);
      addLog(`Restored to ${d}`, "ok");
      return d;
    });
    if (dest) {
      setRestored(dest);
      setStatus(`Restored to ${baseName(dest)}`);
      showToast("Backup restored to a new folder", "ok");
      api.openPath(dest).catch(() => undefined);
    }
  };

  if (!packDir) {
    return (
      <div className="page">
        <div className="card hero-empty">
          <div className="hero-glyph">
            <Icon name="archive" size={40} />
          </div>
          <h2>Backup manager</h2>
          <p>Select a pack to see the backup ZIPs created by repairs and restore one to a new folder.</p>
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
            <h3>Backups next to {baseName(packDir)}</h3>
            <p className="muted">
              Repair and remap actions save a ZIP named <span className="mono">{baseName(packDir)}_backup_YYYYMMDD_HHMMSS.zip</span> beside the pack.
            </p>
          </div>
          <div className="head-actions">
            <button className="btn btn-ghost" onClick={() => load(packDir)} disabled={loading}>
              <Icon name="refresh" size={16} /> {loading ? "Scanning…" : "Refresh"}
            </button>
          </div>
        </div>

        {error && (
          <div className="error-card card">
            <Icon name="alert" size={16} /> {error}
          </div>
        )}

        {restored && (
          <div className="result-block">
            <div className="result-line">
              <Icon name="check" size={15} />
              <span>Restored to a new folder:</span>
              <span className="mono grow ellipsis" title={restored}>{restored}</span>
              <button className="btn btn-ghost btn-sm" onClick={() => api.openPath(restored).catch(() => undefined)}>
                <Icon name="external" size={14} /> Open
              </button>
              <button className="btn btn-ghost btn-sm" onClick={() => api.openPath(restored, true).catch(() => undefined)}>
                Reveal
              </button>
            </div>
          </div>
        )}

        {!loading && backups.length === 0 ? (
          <div className="empty-inline">
            <Icon name="archive" size={18} />
            <span>
              No backups found next to this pack yet. Run <strong>Repair</strong> or <strong>Remap all models</strong> and a backup ZIP will appear here.
            </span>
          </div>
        ) : (
          <div className="table-wrap table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Backup</th>
                  <th className="col-num">Size</th>
                  <th className="col-sm">Modified</th>
                  <th className="col-actions">Actions</th>
                </tr>
              </thead>
              <tbody>
                {backups.map((b) => (
                  <tr key={b.path}>
                    <td className="mono cell-path">{b.name}</td>
                    <td className="col-num">{fmtBytes(b.size)}</td>
                    <td className="muted">{b.modified}</td>
                    <td className="col-actions">
                      <button className="btn btn-primary btn-sm" onClick={() => void handleRestore(b)} disabled={busy}>
                        Restore
                      </button>
                      <button className="btn btn-ghost btn-sm" onClick={() => api.openPath(b.path, true).catch(() => undefined)}>
                        Reveal
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
