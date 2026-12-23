import { Icon, type IconName } from "../components/Icon";
import { useStudio, type PageId } from "../store";

type ToolCard = {
  title: string;
  desc: string;
  icon: IconName;
  page: PageId;
  tag: string;
};

const GROUPS: { name: string; tools: ToolCard[] }[] = [
  {
    name: "Core pack pipeline",
    tools: [
      {
        title: "Migrate Pack",
        desc: "Port a legacy 1.12 resource pack to the modern 26.x layout, with rename maps, report and ZIP.",
        icon: "workflow",
        page: "workflow",
        tag: "1.12 → 26.x",
      },
      {
        title: "Pack Validator",
        desc: "Check pack.mcmeta, PNG integrity, JSON, path naming, root files and panorama cubemap.",
        icon: "shield",
        page: "validate",
        tag: "Health",
      },
      {
        title: "Diff & Repair",
        desc: "Compare two packs, remove broken panoramas and legacy folders with an automatic backup.",
        icon: "hammer",
        page: "repair",
        tag: "Repair",
      },
      {
        title: "Export Pack",
        desc: "Validate and build a clean, installable resource pack ZIP next to the pack folder.",
        icon: "download",
        page: "workflow",
        tag: "Release",
      },
    ],
  },
  {
    name: "Textures & models",
    tools: [
      {
        title: "Texture Browser",
        desc: "Preview every PNG in the pack, inspect dimensions and resize textures while protecting GUI and font sheets.",
        icon: "image",
        page: "textures",
        tag: "Preview & resize",
      },
      {
        title: "Texture Editor",
        desc: "Paint pixels with pencil, fill, picker and palette tools, flip/rotate and edit .mcmeta animations with a live strip preview.",
        icon: "pencil",
        page: "editor",
        tag: "Paint & animate",
      },
      {
        title: "Live Preview",
        desc: "Render model JSON with the pack's textures on a cube or flat sprite, and overlay GUI sheets on vanilla.",
        icon: "eye",
        page: "preview",
        tag: "In context",
      },
      {
        title: "Model JSON Editor",
        desc: "Edit model JSON with live validation, remap legacy texture paths and batch-remap all models.",
        icon: "braces",
        page: "models",
        tag: "JSON",
      },
      {
        title: "GUI Checker & Slicer",
        desc: "Compare GUI sheet sizes against vanilla 26.4.1 references and slice sheets into grid tiles.",
        icon: "layout",
        page: "gui",
        tag: "GUI",
      },
    ],
  },
  {
    name: "Inspect & organise",
    tools: [
      {
        title: "Pack Inspector",
        desc: "Search every file in the pack with type, size, dimensions and JSON/animation metadata.",
        icon: "search",
        page: "inspector",
        tag: "Search",
      },
      {
        title: "Backup Manager",
        desc: "Browse repair backups created next to the pack and restore one to a new folder.",
        icon: "archive",
        page: "backups",
        tag: "Restore",
      },
      {
        title: "Template Pack Creator",
        desc: "Generate a clean starter pack at 16, 32, 64, 128 or 256 pixels per texture.",
        icon: "plus",
        page: "template",
        tag: "New pack",
      },
      {
        title: "Pack Hygiene",
        desc: "Broken texture/model references, unused and duplicate textures, find & replace with preview, and rename with reference updates.",
        icon: "sparkles",
        page: "hygiene",
        tag: "Refactor",
      },
      {
        title: "Vanilla Library",
        desc: "Browse the official 26.4 client assets and override any vanilla texture or model in your own pack in one click.",
        icon: "globe",
        page: "vanilla",
        tag: "Overrides",
      },
      {
        title: "Deploy & Pack Info",
        desc: "Detect launcher instances, install the export straight into resourcepacks, edit pack.mcmeta and set the pack icon.",
        icon: "send",
        page: "deploy",
        tag: "Ship",
      },
    ],
  },
];

export default function Tools() {
  const { navigate, busy } = useStudio();
  return (
    <div className="page">
      <div className="card intro-card">
        <div className="intro-icon">
          <Icon name="tools" size={22} />
        </div>
        <div>
          <h3>All tools in one place</h3>
          <p className="muted">
            Every tool from the Python studio now lives inside this window as a dedicated workspace. Pick a tool to
            open it — your selected pack is shared across all of them.
          </p>
        </div>
      </div>

      {GROUPS.map((group) => (
        <section key={group.name} className="tool-group">
          <h4 className="group-title">{group.name}</h4>
          <div className="tool-grid">
            {group.tools.map((t) => (
              <div key={t.title} className="tool-card">
                <div className="tool-card-head">
                  <span className="tool-icon">
                    <Icon name={t.icon} size={20} />
                  </span>
                  <span className="tool-tag">{t.tag}</span>
                </div>
                <h3>{t.title}</h3>
                <p className="muted">{t.desc}</p>
                <button className="btn btn-ghost tool-open" onClick={() => navigate(t.page)} disabled={busy}>
                  Open <Icon name="chevron" size={14} />
                </button>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
