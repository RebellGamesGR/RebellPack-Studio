import { useEffect, useState } from "react";
import { api, errText, pickFolder, type VanillaStatus } from "../api";
import { Icon } from "../components/Icon";
import { useStudio } from "../store";

type Base = "empty" | "vanilla" | "clone";

const BASES: { id: Base; title: string; desc: string; icon: "cube" | "globe" | "archive" }[] = [
  {
    id: "empty",
    title: "Empty template",
    desc: "Clean 26.x folders for blocks, items, entities, GUI and models, a generated pack.png icon and pack.mcmeta.",
    icon: "cube",
  },
  {
    id: "vanilla",
    title: "Vanilla textures",
    desc: "The same skeleton plus every official 26.4.1 texture, copied out of the downloaded vanilla client jar.",
    icon: "globe",
  },
  {
    id: "clone",
    title: "Clone another pack",
    desc: "Copy an existing pack folder as your starting point. The original stays untouched.",
    icon: "archive",
  },
];

export default function CreatePack() {
  const { setPackDir, refreshSummary, run, addLog, setStatus, showToast, completeJob, navigate, busy } = useStudio();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [base, setBase] = useState<Base>("empty");
  const [parent, setParent] = useState("");
  const [source, setSource] = useState("");
  const [vanilla, setVanilla] = useState<VanillaStatus | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [created, setCreated] = useState<{ dir: string; copied: number; name: string; base: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .vanillaStatus()
      .then(setVanilla)
      .catch(() => setVanilla(null));
  }, []);

  const pickParent = async () => {
    const d = await pickFolder("Choose where the new pack folder will be created");
    if (d) setParent(d);
  };
  const pickSource = async () => {
    const d = await pickFolder("Choose the pack folder to copy");
    if (d) setSource(d);
  };

  const downloadVanilla = async () => {
    setDownloading(true);
    setError(null);
    try {
      addLog("Downloading the vanilla client jar (about 40 MB) …", "cmd");
      const st = await api.downloadVanilla();
      setVanilla(st);
      addLog("Vanilla library downloaded", "ok");
      showToast("Vanilla library downloaded", "ok");
    } catch (e) {
      setError(errText(e));
    } finally {
      setDownloading(false);
    }
  };

  const cleanName = name.trim();
  const vanillaMissing = base === "vanilla" && vanilla !== null && !vanilla.available;
  const canCreate = cleanName.length > 0 && parent.length > 0 && (base !== "clone" || source.length > 0) && !vanillaMissing;
  const sep = parent.includes("\\") ? "\\" : "/";
  const previewPath = parent ? `${parent.replace(/[\\/]+$/, "")}${sep}${cleanName || "MyPack"}` : `…${sep}${cleanName || "MyPack"}`;

  const create = async () => {
    if (!canCreate) return;
    setError(null);
    const res = await run("Creating pack…", async () => {
      addLog(`Creating new pack “${cleanName}” (${base}) in ${parent}`, "cmd");
      const r = await api.createNewPack(parent, cleanName, description, base, base === "clone" ? source : null);
      addLog(`Created ${r.dir}${r.copied ? ` — ${r.copied} file(s) copied` : ""}`, "ok");
      return r;
    });
    if (!res) return;
    setCreated({ dir: res.dir, copied: res.copied, name: res.name, base: res.base });
    setPackDir(res.dir);
    await refreshSummary();
    setStatus(`New pack created: ${res.name}`);
    showToast(`Created “${res.name}”`, "ok");
    completeJob({
      title: "New pack created",
      message: `“${res.name}” is ready at ${res.dir}.`,
      actions: [
        { label: "Texture Browser", run: () => navigate("textures") },
        { label: "Model Editor", run: () => navigate("models") },
        { label: "Validate & export", primary: true, run: () => navigate("deploy") },
      ],
    });
  };

  if (created) {
    return (
      <div className="page">
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Pack created</h3>
              <p className="muted mono">{created.dir}</p>
            </div>
          </div>
          <div className="result-line">
            <Icon name="check" size={15} />
            <span>
              “{created.name}” is ready —{" "}
              {created.base === "clone"
                ? `${created.copied.toLocaleString()} file(s) copied from the source pack.`
                : created.base === "vanilla"
                  ? `${created.copied.toLocaleString()} vanilla texture(s) copied into assets/minecraft/textures/.`
                  : "empty 26.x skeleton with pack.mcmeta and a generated icon."}
            </span>
          </div>
          <div className="card-foot-actions">
            <button className="btn btn-ghost btn-sm" onClick={() => api.openPath(created.dir).catch(() => undefined)}>
              <Icon name="external" size={14} /> Open folder
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => setCreated(null)}>
              <Icon name="plus" size={14} /> Create another
            </button>
            <button className="btn btn-primary btn-sm" onClick={() => navigate("textures")}>
              <Icon name="image" size={14} /> Open the textures
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="card">
        <div className="card-head">
          <div>
            <h3>Create a new pack</h3>
            <p className="muted">Choose where it goes and what it starts from. Nothing existing is modified.</p>
          </div>
        </div>

        <div className="form-grid">
          <label className="field">
            <span className="field-label">Pack name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="My Awesome Pack" spellCheck={false} />
          </label>
          <label className="field">
            <span className="field-label">Description (optional)</span>
            <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Shown in the game's pack list" />
          </label>
        </div>

        <div className="field">
          <span className="field-label">Start from</span>
          <div className="choice-cards">
            {BASES.map((b) => (
              <button
                key={b.id}
                className={`choice-card ${base === b.id ? "active" : ""}`}
                onClick={() => setBase(b.id)}
                type="button"
              >
                <span className="choice-icon">
                  <Icon name={b.icon} size={20} />
                </span>
                <span className="choice-copy">
                  <span className="choice-title">{b.title}</span>
                  <span className="choice-desc">{b.desc}</span>
                </span>
                <span className={`choice-radio ${base === b.id ? "on" : ""}`} />
              </button>
            ))}
          </div>
        </div>

        {base === "vanilla" && vanillaMissing && (
          <div className="banner-warn small">
            <Icon name="alert" size={14} /> The vanilla library (official 26.4.1 client jar, about 40 MB) is not downloaded
            yet.{" "}
            <button className="btn btn-ghost btn-sm" onClick={() => void downloadVanilla()} disabled={downloading}>
              <Icon name="download" size={13} /> {downloading ? "Downloading…" : "Download vanilla library"}
            </button>
          </div>
        )}

        {base === "clone" && (
          <label className="field">
            <span className="field-label">Pack to copy</span>
            <div className="path-field">
              <span className={`path-value ${source ? "" : "placeholder"}`} title={source}>
                {source || "No pack folder selected"}
              </span>
              <button className="btn btn-ghost btn-sm" onClick={() => void pickSource()}>
                <Icon name="folder" size={14} /> Choose
              </button>
            </div>
          </label>
        )}

        <label className="field">
          <span className="field-label">Where to create it</span>
          <div className="path-field">
            <span className={`path-value ${parent ? "" : "placeholder"}`} title={parent}>
              {parent || "No folder selected"}
            </span>
            <button className="btn btn-ghost btn-sm" onClick={() => void pickParent()}>
              <Icon name="folder" size={14} /> Choose
            </button>
          </div>
        </label>

        {error && <div className="error-card">{error}</div>}

        <div className="template-preview muted">
          <Icon name="cube" size={16} />
          <span>
            Will create: <span className="mono">{previewPath}</span>{" "}
            {base === "vanilla"
              ? "— with 26.x pack.mcmeta, generated icon and all vanilla 26.4.1 textures."
              : base === "clone"
                ? "— a full copy of the chosen pack."
                : "— with 26.x pack.mcmeta, generated icon and empty texture folders."}
          </span>
        </div>

        <div className="card-foot-actions">
          <button className="btn btn-primary" onClick={() => void create()} disabled={busy || !canCreate}>
            <Icon name="plus" size={16} /> Create pack
          </button>
        </div>
      </div>
    </div>
  );
}
