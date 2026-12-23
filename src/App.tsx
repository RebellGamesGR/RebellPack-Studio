import { useEffect } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { api, baseName } from "./api";
import { Icon, type IconName } from "./components/Icon";
import { ConfirmHost, PackIntentModal, ToastHost, UpdateHost, WelcomeModal } from "./components/Overlays";
import About from "./pages/About";
import Backups from "./pages/Backups";
import Dashboard from "./pages/Dashboard";
import Deploy from "./pages/Deploy";
import Guide from "./pages/Guide";
import GuiTools from "./pages/GuiTools";
import Hygiene from "./pages/Hygiene";
import Inspector from "./pages/Inspector";
import Models from "./pages/Models";
import Preview from "./pages/Preview";
import Repair from "./pages/Repair";
import Template from "./pages/Template";
import TextureEditor from "./pages/TextureEditor";
import Textures from "./pages/Textures";
import Tools from "./pages/Tools";
import Validate from "./pages/Validate";
import Vanilla from "./pages/Vanilla";
import Workflow from "./pages/Workflow";
import { StudioProvider, useStudio, type PageId } from "./store";

const NAV: { section: string; items: { id: PageId; label: string; icon: IconName }[] }[] = [
  {
    section: "Workspace",
    items: [
      { id: "dashboard", label: "Dashboard", icon: "dashboard" },
      { id: "workflow", label: "Workflow", icon: "workflow" },
      { id: "tools", label: "All Tools", icon: "tools" },
    ],
  },
  {
    section: "Pack tools",
    items: [
      { id: "validate", label: "Validator", icon: "shield" },
      { id: "textures", label: "Texture Browser", icon: "image" },
      { id: "editor", label: "Texture Editor", icon: "pencil" },
      { id: "models", label: "Model Editor", icon: "braces" },
      { id: "preview", label: "Live Preview", icon: "eye" },
      { id: "hygiene", label: "Pack Hygiene", icon: "sparkles" },
      { id: "inspector", label: "Inspector", icon: "search" },
      { id: "gui", label: "GUI Tools", icon: "layout" },
      { id: "repair", label: "Diff & Repair", icon: "hammer" },
      { id: "backups", label: "Backups", icon: "archive" },
      { id: "vanilla", label: "Vanilla Library", icon: "globe" },
      { id: "deploy", label: "Deploy & Pack Info", icon: "send" },
    ],
  },
  {
    section: "Help",
    items: [
      { id: "guide", label: "Workflow Guide", icon: "book" },
      { id: "about", label: "About", icon: "info" },
    ],
  },
];

const META: Record<PageId, { title: string; subtitle: string }> = {
  dashboard: { title: "Dashboard", subtitle: "Overview and pack status" },
  workflow: { title: "Workflow", subtitle: "One-window guided actions" },
  tools: { title: "All Tools", subtitle: "Every studio tool in one place" },
  validate: { title: "Validator", subtitle: "Health checks for your resource pack" },
  textures: { title: "Texture Browser", subtitle: "Preview, inspect and resize textures" },
  models: { title: "Model Editor", subtitle: "Edit model JSON and remap texture paths" },
  inspector: { title: "Pack Inspector", subtitle: "Search and inspect every asset" },
  gui: { title: "GUI Tools", subtitle: "Compare GUI sizes and slice sheets" },
  repair: { title: "Diff & Repair", subtitle: "Compare packs, repair issues, launch Blockbench" },
  backups: { title: "Backups", subtitle: "Review and restore repair backups" },
  template: { title: "Template Pack", subtitle: "Create a clean starter pack" },
  guide: { title: "Workflow Guide", subtitle: "Recommended order of operations" },
  about: { title: "About", subtitle: "Version and quick start" },
  editor: { title: "Texture Editor", subtitle: "Paint pixels and edit animation sidecars" },
  preview: { title: "Live Preview", subtitle: "See models and GUI sheets in context" },
  hygiene: { title: "Pack Hygiene", subtitle: "References, unused textures, duplicates and refactors" },
  vanilla: { title: "Vanilla Library", subtitle: "Browse official vanilla assets and override them" },
  deploy: { title: "Deploy & Pack Info", subtitle: "Install into a launcher and edit pack.mcmeta" },
};

function renderPage(page: PageId) {
  switch (page) {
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
    case "preview":
      return <Preview />;
    case "hygiene":
      return <Hygiene />;
    case "vanilla":
      return <Vanilla />;
    case "deploy":
      return <Deploy />;
  }
}

function Shell() {
  const { page, navigate, packDir, importPack, unloadPack, selectPack, dark, toggleTheme, status, busy, summary, appVersion, update, checkForUpdates, addLog, showToast } = useStudio();
  const meta = META[page];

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
          {NAV.map((group) => (
            <div key={group.section} className="nav-group">
              <div className="nav-section">{group.section}</div>
              {group.items.map((item) => (
                <button
                  key={item.id}
                  className={`nav-item ${page === item.id ? "active" : ""}`}
                  onClick={() => navigate(item.id)}
                >
                  <Icon name={item.icon} size={17} />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          ))}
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
            <h1>{meta.title}</h1>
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
      <WelcomeModal />
    </div>
  );
}

export default function App() {
  return (
    <StudioProvider>
      <Shell />
    </StudioProvider>
  );
}
