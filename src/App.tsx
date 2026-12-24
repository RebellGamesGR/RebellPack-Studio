import { useEffect } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { api, baseName } from "./api";
import { Icon, type IconName } from "./components/Icon";
import { ConfirmHost, JobCompleteModal, PackIntentModal, ToastHost, UpdateHost, WelcomeModal } from "./components/Overlays";
import About from "./pages/About";
import Backups from "./pages/Backups";
import ChangeVersion from "./pages/ChangeVersion";
import CreatePack from "./pages/CreatePack";
import Dashboard from "./pages/Dashboard";
import Deploy from "./pages/Deploy";
import Guide from "./pages/Guide";
import GuiTools from "./pages/GuiTools";
import Home from "./pages/Home";
import Hygiene from "./pages/Hygiene";
import Inspector from "./pages/Inspector";
import Models from "./pages/Models";
import Repair from "./pages/Repair";
import Template from "./pages/Template";
import TextureEditor from "./pages/TextureEditor";
import Textures from "./pages/Textures";
import Tools from "./pages/Tools";
import Validate from "./pages/Validate";
import Vanilla from "./pages/Vanilla";
import Workflow from "./pages/Workflow";
import { JOBS, StudioProvider, useStudio, type PageId } from "./store";

const ITEMS: Record<PageId, { label: string; icon: IconName }> = {
  home: { label: "Home", icon: "dashboard" },
  dashboard: { label: "Dashboard", icon: "dashboard" },
  workflow: { label: "Workflow", icon: "workflow" },
  tools: { label: "All Tools", icon: "tools" },
  validate: { label: "Validator", icon: "shield" },
  textures: { label: "Texture Browser", icon: "image" },
  editor: { label: "Texture Editor", icon: "pencil" },
  models: { label: "Model Editor", icon: "braces" },
  hygiene: { label: "Pack Hygiene", icon: "sparkles" },
  inspector: { label: "Inspector", icon: "search" },
  gui: { label: "GUI Tools", icon: "layout" },
  repair: { label: "Diff & Repair", icon: "hammer" },
  backups: { label: "Backups", icon: "archive" },
  vanilla: { label: "Vanilla Library", icon: "globe" },
  deploy: { label: "Deploy & Pack Info", icon: "send" },
  template: { label: "Template Pack", icon: "plus" },
  guide: { label: "Workflow Guide", icon: "book" },
  about: { label: "About", icon: "info" },
  create: { label: "New Pack", icon: "plus" },
  version: { label: "Change Version", icon: "sliders" },
};

const NAV: { section: string; items: PageId[] }[] = [
  { section: "Start", items: ["home", "dashboard", "workflow", "tools"] },
  { section: "Edit", items: ["textures", "editor", "models", "hygiene", "inspector", "gui", "vanilla"] },
  { section: "Check & ship", items: ["validate", "repair", "backups", "deploy"] },
  { section: "Help", items: ["guide", "about"] },
];

const META: Record<PageId, { title: string; subtitle: string }> = {
  home: { title: "Home", subtitle: "What do you want to do?" },
  dashboard: { title: "Dashboard", subtitle: "Overview and pack status" },
  workflow: { title: "Workflow", subtitle: "One-window guided actions" },
  tools: { title: "All Tools", subtitle: "Every studio tool in one place" },
  validate: { title: "Validator", subtitle: "Health checks for your resource pack" },
  textures: { title: "Texture Browser", subtitle: "Preview, inspect and resize textures" },
  models: { title: "Model Editor", subtitle: "Visual model editor with live 3D preview" },
  inspector: { title: "Pack Inspector", subtitle: "Search and inspect every asset" },
  gui: { title: "GUI Tools", subtitle: "Check sizes, compare with vanilla and slice sheets" },
  repair: { title: "Diff & Repair", subtitle: "Compare packs, repair issues, launch Blockbench" },
  backups: { title: "Backups", subtitle: "Review and restore repair backups" },
  template: { title: "Template Pack", subtitle: "Create a clean starter pack" },
  guide: { title: "Workflow Guide", subtitle: "Recommended order of operations" },
  about: { title: "About", subtitle: "Version and quick start" },
  editor: { title: "Texture Editor", subtitle: "Paint pixels and edit animation sidecars" },
  hygiene: { title: "Pack Hygiene", subtitle: "References, unused textures, duplicates and refactors" },
  vanilla: { title: "Vanilla Library", subtitle: "Browse official vanilla assets and override them" },
  deploy: { title: "Deploy & Pack Info", subtitle: "Install into a launcher and edit pack.mcmeta" },
  create: { title: "New Pack", subtitle: "Create a pack from a template, from vanilla or by cloning" },
  version: { title: "Change Version", subtitle: "Update the pack format or migrate an old pack" },
};

function renderPage(page: PageId) {
  switch (page) {
    case "home":
      return <Home />;
    case "create":
      return <CreatePack />;
    case "version":
      return <ChangeVersion />;
    case "dashboard":
      return <Dashboard />;
    case "workflow":
      return <Workflow />;
    case "tools":
      return <Tools />;
    case "validate":
      return <Validate />;
    case "textures":
      return <Textures />;
    case "models":
      return <Models />;
    case "inspector":
      return <Inspector />;
    case "gui":
      return <GuiTools />;
    case "repair":
      return <Repair />;
    case "backups":
      return <Backups />;
    case "template":
      return <Template />;
    case "guide":
      return <Guide />;
    case "about":
      return <About />;
    case "editor":
      return <TextureEditor />;
    case "hygiene":
      return <Hygiene />;
    case "vanilla":
      return <Vanilla />;
    case "deploy":
      return <Deploy />;
  }
}

function Shell() {
  const {
    page,
    navigate,
    packDir,
    importPack,
    unloadPack,
    selectPack,
    dark,
    toggleTheme,
    status,
    busy,
    summary,
    appVersion,
    update,
    checkForUpdates,
    addLog,
    showToast,
    advanced,
    setAdvanced,
    job,
    exitJob,
  } = useStudio();
  const meta = META[page];
  const guided = job !== null && !advanced;

  // Drag & drop a pack folder (or ZIP) onto the window.
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    getCurrentWebview()
      .onDragDropEvent((event) => {
        if (event.payload.type !== "drop" || event.payload.paths.length === 0) return;
        const path = event.payload.paths[0];
        if (path.toLowerCase().endsWith(".zip")) {
          api
            .unpackZip(path)
            .then((dir) => {
              importPack(dir);
              showToast(`Unpacked ${baseName(dir)}`, "ok");
            })
            .catch((e) => addLog(`Could not unpack ${path}: ${String(e)}`, "error"));
        } else {
          importPack(path);
          addLog(`Dropped pack folder: ${path}`, "cmd");
        }
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => undefined);
    return () => {
      if (unlisten) unlisten();
    };
  }, [importPack, addLog, showToast]);

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <Icon name="cube" size={22} />
          </div>
          <div className="brand-copy">
            <div className="brand-name">
              RebellPack <span>Studio</span>
            </div>
            <div className="brand-sub">Resource Pack Toolkit</div>
          </div>
        </div>

        <nav className="nav">
          {guided && job ? (
            <>
              <div className="nav-group">
                <div className="nav-section">Current job</div>
                <div className="nav-job">
                  <div className="nav-job-title">{JOBS[job].title}</div>
                  <div className="nav-job-sub">Guided — only this job&#39;s tools are shown</div>
                </div>
              </div>
              <div className="nav-group">
                <div className="nav-section">This job</div>
                {JOBS[job].pages.map((id) => (
                  <button
                    key={id}
                    className={`nav-item ${page === id ? "active" : ""}`}
                    onClick={() => navigate(id)}
                  >
                    <Icon name={ITEMS[id].icon} size={17} />
                    <span>{ITEMS[id].label}</span>
                  </button>
                ))}
              </div>
              <div className="nav-group nav-group-end">
                <button className="nav-ghost" onClick={exitJob}>
                  <Icon name="workflow" size={15} /> Change job
                </button>
                <button className="nav-ghost" onClick={() => setAdvanced(true)}>
                  <Icon name="tools" size={15} /> Show all tools
                </button>
              </div>
            </>
          ) : !advanced ? (
            <>
              <div className="nav-group">
                <button
                  className={`nav-item ${page === "home" ? "active" : ""}`}
                  onClick={() => navigate("home")}
                >
                  <Icon name="dashboard" size={17} />
                  <span>Home — choose a job</span>
                </button>
              </div>
              <div className="nav-group">
                <div className="nav-section">Quick access</div>
                <button
                  className={`nav-item ${page === "dashboard" ? "active" : ""}`}
                  onClick={() => navigate("dashboard")}
                >
                  <Icon name="dashboard" size={17} />
                  <span>Dashboard</span>
                </button>
                <button
                  className={`nav-item ${page === "workflow" ? "active" : ""}`}
                  onClick={() => navigate("workflow")}
                >
                  <Icon name="workflow" size={17} />
                  <span>Workflow</span>
                </button>
              </div>
              <div className="nav-group nav-group-end">
                <button className="nav-ghost" onClick={() => setAdvanced(true)}>
                  <Icon name="tools" size={15} /> Show all tools
                </button>
              </div>
            </>
          ) : (
            <>
              {NAV.map((group) => (
                <div key={group.section} className="nav-group">
                  <div className="nav-section">{group.section}</div>
                  {group.items.map((id) => (
                    <button
                      key={id}
                      className={`nav-item ${page === id ? "active" : ""}`}
                      onClick={() => navigate(id)}
                    >
                      <Icon name={ITEMS[id].icon} size={17} />
                      <span>{ITEMS[id].label}</span>
                    </button>
                  ))}
                </div>
              ))}
              <div className="nav-group nav-group-end">
                <button
                  className="nav-ghost"
                  onClick={() => {
                    setAdvanced(false);
                    exitJob();
                  }}
                >
                  <Icon name="workflow" size={15} /> Back to jobs
                </button>
              </div>
            </>
          )}
        </nav>

        <div className="sidebar-foot">
          <button
            className={`theme-toggle sidebar-update ${update.status === "available" ? "update-ready" : ""}`}
            onClick={() => void checkForUpdates(false)}
            disabled={update.status === "checking" || update.status === "downloading" || update.status === "installing"}
            title="Check GitHub Releases for a newer version"
          >
            {update.status === "checking" ? <span className="spinner" /> : <Icon name="download" size={16} />}
            <span>
              {update.status === "checking"
                ? "Checking for updates…"
                : update.status === "available"
                  ? `Update available — v${update.version}`
                  : "Check for updates"}
            </span>
          </button>
          <button className="theme-toggle" onClick={toggleTheme} title="Switch theme">
            <Icon name={dark ? "sun" : "moon"} size={16} />
            <span>{dark ? "Light mode" : "Dark mode"}</span>
          </button>
          <div className="sidebar-version">{appVersion ? `v${appVersion}` : "RebellPack Studio"} · Tauri 2 · Rust</div>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="topbar-title">
            <div className="topbar-title-row">
              <h1>{meta.title}</h1>
              {job && (
                <span className="job-badge" title={`Current job: ${JOBS[job].title}`}>
                  <Icon name="workflow" size={13} /> {JOBS[job].short}
                </span>
              )}
              {advanced && (
                <span className="job-badge job-badge-adv">
                  <Icon name="tools" size={13} /> All tools
                </span>
              )}
            </div>
            <p>{meta.subtitle}</p>
          </div>
          <div className="topbar-right">
            <button className="pack-chip" onClick={() => void selectPack()} title="Select a different pack folder">
              <span className="pack-chip-icon">
                <Icon name="folder" size={17} />
              </span>
              <span className="pack-chip-copy">
                <span className="pack-chip-name">{packDir ? summary?.name || baseName(packDir) : "No pack selected"}</span>
                <span className="pack-chip-path">{packDir || "Click to choose a resource pack folder"}</span>
              </span>
              <Icon name="chevron" size={14} className="pack-chip-arrow" />
            </button>
            {packDir && (
              <button className="icon-btn" onClick={unloadPack} title="Close the pack (unload it from the studio)">
                <Icon name="close" size={18} />
              </button>
            )}
            <button className="icon-btn" onClick={toggleTheme} title={dark ? "Switch to light mode" : "Switch to dark mode"}>
              <Icon name={dark ? "sun" : "moon"} size={18} />
            </button>
          </div>
        </header>

        <main className="content">{renderPage(page)}</main>

        <footer className="statusbar">
          <span className={`status-dot ${busy ? "status-dot-busy" : ""}`} />
          <span className="status-text ellipsis">{status}</span>
          <span className="status-right">
            {packDir ? `${summary?.name || baseName(packDir)} · ` : ""}
            RebellPack Studio{appVersion ? ` ${appVersion}` : ""}
          </span>
        </footer>
      </div>

      <ConfirmHost />
      <ToastHost />
      <UpdateHost />
      <PackIntentModal />
      <JobCompleteModal />
      <WelcomeModal />
    </div>
  );
}

/** A pop-out editor window: same frontend, minimal chrome, one texture or model. */
function PopoutShell({ windowKind, rel }: { windowKind: "texture" | "model"; rel: string }) {
  const { packDir, summary, setPendingTexture, dark, toggleTheme, status, appVersion } = useStudio();

  useEffect(() => {
    if (windowKind === "texture" && rel) setPendingTexture(rel);
  }, [windowKind, rel, setPendingTexture]);

  return (
    <div className="app popout-app">
      <div className="main">
        <header className="topbar popout-topbar">
          <div className="topbar-title">
            <div className="topbar-title-row">
              <h1>{windowKind === "texture" ? "Texture Editor" : "Model Editor"}</h1>
              <span className="job-badge">
                <Icon name="external" size={13} /> separate window
              </span>
            </div>
            <p>{packDir ? `${summary?.name || baseName(packDir)} — edits save to the same pack` : "Loading pack…"}</p>
          </div>
          <div className="topbar-right">
            <button className="icon-btn" onClick={toggleTheme} title={dark ? "Switch to light mode" : "Switch to dark mode"}>
              <Icon name={dark ? "sun" : "moon"} size={18} />
            </button>
          </div>
        </header>
        <main className="content">
          {!packDir ? (
            <div className="page">
              <div className="card muted">Loading pack…</div>
            </div>
          ) : windowKind === "texture" ? (
            <TextureEditor />
          ) : (
            <Models initialRel={rel} />
          )}
        </main>
        <footer className="statusbar">
          <span className="status-dot" />
          <span className="status-text ellipsis">{status}</span>
          <span className="status-right">
            {packDir ? `${summary?.name || baseName(packDir)} · ` : ""}
            RebellPack Studio{appVersion ? ` ${appVersion}` : ""}
          </span>
        </footer>
      </div>
      <ConfirmHost />
      <ToastHost />
    </div>
  );
}

export default function App() {
  const params = new URLSearchParams(window.location.search);
  const win = params.get("window");
  if (win === "texture" || win === "model") {
    return (
      <StudioProvider>
        <PopoutShell windowKind={win} rel={params.get("rel") ?? ""} />
      </StudioProvider>
    );
  }
  return (
    <StudioProvider>
      <Shell />
    </StudioProvider>
  );
}
