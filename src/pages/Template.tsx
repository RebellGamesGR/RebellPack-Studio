import { useState } from "react";
import { api, baseName, pickFolder } from "../api";
import { Icon } from "../components/Icon";
import { useStudio } from "../store";

const RESOLUTIONS = [16, 32, 64, 128, 256];

export default function Template() {
  const { run, addLog, setStatus, showToast, setPackDir, navigate, busy } = useStudio();
  const [parent, setParent] = useState("");
  const [name, setName] = useState("MyPack");
  const [resolution, setResolution] = useState(64);
  const [created, setCreated] = useState<string | null>(null);

  const chooseParent = async () => {
    const dir = await pickFolder("Select the folder that will contain the new template pack");
    if (dir) setParent(dir);
  };

  const handleCreate = async () => {
    if (!parent) {
      showToast("Choose an output folder first", "error");
      return;
    }
    const out = await run("Creating template pack…", async () => {
      const dir = await api.createTemplatePack(parent, name, resolution);
      addLog(`Template pack created: ${dir}`, "ok");
      return dir;
    });
    if (out) {
      setCreated(out);
      setStatus(`Template created: ${baseName(out)}`);
      showToast(`Created ${baseName(out)}`, "ok");
    }
  };

  return (
    <div className="page">
      <div className="card">
        <div className="card-head">
          <div>
            <h3>Template pack creator</h3>
            <p className="muted">
              Generate a clean starter resource pack with the 26.x <span className="mono">pack.mcmeta</span> and texture folders ready for your art.
            </p>
          </div>
        </div>

        <div className="form-grid">
          <label className="field">
            <span className="field-label">Output folder</span>
            <div className="path-field">
              <span className={`path-value ${parent ? "" : "placeholder"}`} title={parent}>
                {parent || "No folder selected"}
              </span>
              <button className="btn btn-ghost btn-sm" onClick={() => void chooseParent()}>
                <Icon name="folder" size={14} /> Choose
              </button>
            </div>
          </label>

          <label className="field">
            <span className="field-label">Pack name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="MyPack" spellCheck={false} />
          </label>

          <div className="field">
            <span className="field-label">Base texture resolution</span>
            <div className="res-chips">
              {RESOLUTIONS.map((r) => (
                <button
                  key={r}
                  className={`res-chip ${resolution === r ? "active" : ""}`}
                  onClick={() => setResolution(r)}
                >
                  {r}×
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="template-preview muted">
          <Icon name="cube" size={16} />
          <span>
            Will create: <span className="mono">{parent ? `${parent.replace(/[\\/]+$/, "")}${parent.includes("\\") ? "\\" : "/"}${name.trim() || "MyPack"}_${resolution}x` : `…/${name.trim() || "MyPack"}_${resolution}x`}</span>
          </span>
        </div>

        <div className="card-foot-actions">
          <button className="btn btn-primary" onClick={() => void handleCreate()} disabled={busy || !parent}>
            <Icon name="plus" size={16} /> Create template pack
          </button>
        </div>
      </div>

      {created && (
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Template ready</h3>
              <p className="muted mono">{created}</p>
            </div>
          </div>
          <div className="result-line">
            <Icon name="check" size={15} />
            <span>
              Created a {resolution}× template with <span className="mono">textures/block</span>, <span className="mono">textures/item</span> and <span className="mono">textures/entity</span>.
            </span>
          </div>
          <div className="card-foot-actions">
            <button className="btn btn-ghost btn-sm" onClick={() => api.openPath(created).catch(() => undefined)}>
              <Icon name="external" size={14} /> Open folder
            </button>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => {
                setPackDir(created);
                navigate("dashboard");
              }}
            >
              <Icon name="check" size={14} /> Use this pack
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
