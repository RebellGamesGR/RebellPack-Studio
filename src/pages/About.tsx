import { Icon } from "../components/Icon";
import { useStudio } from "../store";

const FEATURES = [
  "Portable 1.12 → 26.x pack migration with rename maps, cross-folder moves and a full report",
  "Pack validator: pack.mcmeta, PNG decoding, JSON, path naming, root files, panorama cubemap",
  "Diff, one-click repair with automatic backup ZIPs and Blockbench launch",
  "Texture browser with previews, nearest-neighbour resize and protected GUI/font sheets",
  "Model JSON editor with validation and batch texture-path remapping",
  "Pack inspector with search, dimensions and animation/JSON metadata",
  "GUI checker against vanilla 26.4.1 reference sizes and a GUI sheet slicer",
  "Backup manager with safe restore to a new folder, template pack creator, clean ZIP export",
];

export default function About() {
  const { openWelcome, navigate, appVersion, update, checkForUpdates, config, updateConfig } = useStudio();
  const checking = update.status === "checking" || update.status === "downloading" || update.status === "installing";
  return (
    <div className="page">
      <div className="card about-hero">
        <div className="about-mark">
          <Icon name="cube" size={34} />
        </div>
        <div>
          <h2>RebellPack Studio</h2>
          <p className="muted">Version {appVersion || "…"} — Tauri 2 · React 19 · Rust backend</p>
          <p className="about-desc">
            A workflow-oriented Minecraft resource pack toolkit. The Python/Tkinter studio remains in the original
            RebellPack folder as a fallback; this Rust build replaces it tool by tool with the same shared rename
            maps and target path tables baked into the binary.
          </p>
        </div>
      </div>

      <div className="about-cols">
        <div className="card">
          <div className="card-head">
            <div>
              <h3>What's inside</h3>
            </div>
          </div>
          <ul className="feature-list">
            {FEATURES.map((f) => (
              <li key={f}>
                <Icon name="check" size={15} /> <span>{f}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <h3>Quick start</h3>
            </div>
          </div>
          <ol className="quick-list">
            <li>Select your pack folder from the top bar.</li>
            <li>Open <strong>Workflow</strong> and run migration if the pack is from 1.12.</li>
            <li>Run <strong>Validate</strong> and repair anything it flags.</li>
            <li>Browse textures and models, resizing to your target resolution.</li>
            <li>Export the pack as a clean ZIP and install it in Minecraft.</li>
          </ol>
          <div className="card-foot-actions">
            <button className="btn btn-ghost btn-sm" onClick={openWelcome}>
              <Icon name="info" size={14} /> Show welcome tour
            </button>
            <button className="btn btn-primary btn-sm" onClick={() => navigate("workflow")}>
              <Icon name="workflow" size={14} /> Open workflow
            </button>
          </div>
          <p className="about-note muted small">
            Settings and the last selected pack are stored in <span className="mono">%APPDATA%/RebellPackStudio/config.json</span> —
            the same file the Python tools read, so both studios stay in step.
          </p>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <div>
            <h3>Updates</h3>
            <p className="muted">
              New versions are published on GitHub Releases. The studio reads the release's <span className="mono">latest.json</span>,
              verifies the download with its built-in signature key and installs it over the current version — packs and settings stay untouched.
            </p>
          </div>
          <div className="head-actions">
            <button className="btn btn-primary" onClick={() => void checkForUpdates(false)} disabled={checking}>
              <Icon name="refresh" size={15} /> {checking ? "Checking…" : "Check for updates"}
            </button>
          </div>
        </div>
        <p className="update-about-line">
          {update.status === "available" && (
            <>
              <Icon name="download" size={15} /> <strong>v{update.version}</strong> is available — current version is v{appVersion || "?"}.
            </>
          )}
          {update.status === "uptodate" && (
            <>
              <Icon name="check" size={15} /> You're on the latest version (v{appVersion || "?"}).
            </>
          )}
          {update.status === "error" && (
            <>
              <Icon name="alert" size={15} /> Last check failed: {update.error}
            </>
          )}
          {(update.status === "idle" || update.status === "checking") && (
            <>
              <Icon name="info" size={15} /> Current version v{appVersion || "?"}.
            </>
          )}
        </p>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={config?.auto_check_updates !== false}
            onChange={(e) => updateConfig({ auto_check_updates: e.target.checked })}
          />
          <span>Check for updates automatically when the studio starts</span>
        </label>
        {config?.skip_version ? (
          <p className="about-note muted small">
            v{config.skip_version} was skipped — the startup check stays quiet about it. Later versions are still offered,
            and <strong>Check for updates</strong> always shows it.{" "}
            <button className="link-btn" onClick={() => updateConfig({ skip_version: "" })}>
              Clear
            </button>
          </p>
        ) : null}
      </div>
    </div>
  );
}
