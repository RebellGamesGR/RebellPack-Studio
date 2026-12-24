import { invoke } from "@tauri-apps/api/core";
import { getVersion } from "@tauri-apps/api/app";
import { open, save } from "@tauri-apps/plugin-dialog";
import { emit } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";

// ---------- Types mirrored from the Rust structs ----------

export type Config = {
  last_pack: string;
  dark_mode: boolean;
  welcome_seen: boolean;
  auto_check_updates: boolean;
  skip_version: string;
  custom_resourcepacks: string;
  /** v4: full sidebar (advanced mode) instead of the job-guided sidebar. */
  advanced_mode: boolean;
  /** v4: recently opened pack folders, newest first. */
  recent_packs: string[];
  /** v4.2: recent brush colours (hex), newest first. */
  recent_colors: string[];
};

/** Pack format range of modern 26.x packs (pack.mcmeta min_format / max_format). */
export const LATEST_MIN_FORMAT = 97;
export const LATEST_MAX_FORMAT = 104;

export type ScreenPick = { hex: string; r: number; g: number; b: number };

export type ExportZipResult = { zipPath: string; files: number; skipped: string[] };

export type NewPackResult = {
  dir: string;
  name: string;
  base: string;
  copied: number;
  skipped: number;
  minFormat: number;
  maxFormat: number;
};

export type Issue = {
  level: "error" | "warn" | "ok" | "summary" | string;
  message: string;
};

export type ValidateResult = {
  issues: Issue[];
  errors: number;
  warnings: number;
  files: number;
  pngs: number;
  badPngs: number;
  badJson: number;
  summary: string;
};

export type PackSummary = {
  path: string;
  name: string;
  exists: boolean;
  files: number;
  pngs: number;
  sizeBytes: number;
  errors: number;
  warnings: number;
  healthy: boolean;
  hint: string;
};

export type MigrateStats = {
  source: number;
  copied: number;
  mapped: number;
  unmapped: number;
  skipped: number;
  collisions: number;
  /** Files copied from the custom target pack as the base of a merged migration (0 for built-in targets). */
  baseFiles: number;
};

export type MigrationTarget = {
  id: string;
  label: string;
  /** Suffix appended to the source folder name for the default output folder. */
  suffix: string;
  /** pack_format the target writes; null for the current 26.x range target. */
  packFormat: number | null;
};

/** Summary of a folder chosen as a custom migration target (another resource pack's layout). */
export type CustomTargetInfo = {
  label: string;
  /** Folder-name part used for the default output folder (<source>_<suffix>). */
  suffix: string;
  /** pack_format copied from that pack's pack.mcmeta; null for a min_format/max_format range. */
  packFormat: number | null;
  minFormat: number;
  maxFormat: number;
  /** assets/minecraft files in that pack — the manifest migration checks against. */
  assets: number;
  /** textures/entity PNGs whose dimensions were read for the UV aspect check. */
  entityTextures: number;
};

export type MigrateResult = {
  /** Target layout that was written (`26.4`, `1.20.1`, `1.16.5`, …). */
  target: string;
  targetLabel: string;
  outDir: string;
  zipPath: string;
  reportPath: string;
  stats: MigrateStats;
  unresolved: string[];
  /** Legacy textures left out because the modern entity model uses a different UV layout. */
  incompatible: string[];
};

export type ExportResult = { zipPath: string; files: number };

export type RepairResult = { backupPath: string | null; removed: string[] };

export type DiffResult = {
  oldFiles: number;
  newFiles: number;
  addedCount: number;
  removedCount: number;
  added: string[];
  removed: string[];
  truncated: boolean;
};

export type BackupEntry = { path: string; name: string; size: number; modified: string };

export type InspectRow = { rel: string; kind: string; size: number; dims: string; info: string };

export type GuiRow = { status: "OK" | "MISMATCH" | "CUSTOM" | "BROKEN"; rel: string; current: string; expected: string };
export type GuiReport = { rows: GuiRow[]; ok: number; mismatch: number; custom: number; broken: number; hasGui: boolean };

export type TextureEntry = {
  rel: string;
  path: string;
  width: number | null;
  height: number | null;
  size: number;
  /** True when a .png.mcmeta sidecar (animation / metadata) exists next to the PNG. */
  anim: boolean;
};

export type TextureData = { b64: string; width: number; height: number; size: number };

export type ResizeResult = {
  outDir: string;
  resized: number;
  protectedCount: number;
  copied: number;
  failed: number;
};

export type JsonCheck = { ok: boolean; error: string | null; line: number | null; column: number | null };
export type RemapTextResult = { content: string; changes: number };
export type RemapAllResult = { backup: string; changed: number; failed: number };

// ---------- v3 types ----------

export type RefIssue = { file: string; kind: string; reference: string; expected: string; variable: string };
export type RefReport = { files: number; references: number; missing: RefIssue[] };

export type UnusedEntry = { rel: string; size: number };
export type UnusedReport = { textureCount: number; unused: UnusedEntry[] };

export type DupGroup = { size: number; files: string[] };
export type DupReport = { textureCount: number; groups: DupGroup[]; wastedBytes: number };

export type ReplaceHit = { file: string; line: number; before: string; after: string };
export type ReplaceReport = {
  filesChanged: number;
  occurrences: number;
  hits: ReplaceHit[];
  truncated: boolean;
  applied: boolean;
  backup: string | null;
};

export type RenameHit = { file: string; line: number; before: string; after: string };
export type RenameReport = {
  oldRel: string;
  newRel: string;
  hits: RenameHit[];
  filesChanged: number;
  referencesUpdated: number;
  moved: string[];
  applied: boolean;
  backup: string | null;
};

export type AnimInfo = {
  exists: boolean;
  path: string;
  raw: string;
  frametime: number;
  interpolate: boolean;
  hasFrames: boolean;
};

export type VanillaStatus = { available: boolean; version: string; jarPath: string; size: number };

export type LauncherTarget = { id: string; label: string; resourcepacks: string; exists: boolean; kind: string };

export type PackMetaInfo = {
  raw: string;
  description: string;
  minFormat: number | null;
  maxFormat: number | null;
  packFormat: number | null;
  hasIcon: boolean;
};

export type PreviewTexture = { var: string; reference: string; pngRel: string; inPack: boolean; vanilla: boolean };
export type ModelListing = { pack: string[]; vanilla: string[]; vanillaAvailable: boolean };
export type ModelSource = { text: string; source: string; rel: string };

export type ModelInfo = {
  model: string;
  parent: string;
  cube: boolean;
  item: boolean;
  textures: PreviewTexture[];
  missing: string[];
  /** Set when the previewed file is an item definition (items/<name>.json). */
  definition: string;
};

// ---------- Command wrappers ----------

export const api = {
  getConfig: () => invoke<Config>("get_config"),
  saveConfig: (config: Config) => invoke<void>("save_config", { config }),

  analyzePack: (packDir: string) => invoke<PackSummary>("analyze_pack", { packDir }),
  validatePack: (packDir: string) => invoke<ValidateResult>("validate_pack", { packDir }),
  migratePack: (sourceDir: string, outputDir?: string | null, target?: string | null, targetPackDir?: string | null) =>
    invoke<MigrateResult>("migrate_pack", {
      sourceDir,
      outputDir: outputDir ?? null,
      target: target ?? null,
      targetPackDir: targetPackDir ?? null,
    }),
  migrationTargets: () => invoke<MigrationTarget[]>("migration_targets"),
  inspectMigrationTarget: (packDir: string) => invoke<CustomTargetInfo>("inspect_migration_target", { packDir }),
  exportPack: (packDir: string) => invoke<ExportResult>("export_pack", { packDir }),
  repairPack: (packDir: string) => invoke<RepairResult>("repair_pack", { packDir }),
  diffPacks: (oldDir: string, newDir: string) => invoke<DiffResult>("diff_packs", { oldDir, newDir }),

  listBackups: (packDir: string) => invoke<BackupEntry[]>("list_backups", { packDir }),
  restoreBackup: (zipPath: string, packDir: string) =>
    invoke<string>("restore_backup", { zipPath, packDir }),

  createTemplatePack: (parentDir: string, name: string, resolution: number) =>
    invoke<string>("create_template_pack", { parentDir, name, resolution }),
  createNewPack: (parentDir: string, name: string, description: string, base: "empty" | "vanilla" | "clone", sourceDir?: string | null) =>
    invoke<NewPackResult>("create_new_pack", { parentDir, name, description, base, sourceDir: sourceDir ?? null }),
  createTexture: (packDir: string, rel: string, width: number, height: number, template: "transparent" | "white" | "checker") =>
    invoke<string>("create_texture", { packDir, rel, width, height, template }),
  importTexture: (packDir: string, sourcePath: string, rel: string) =>
    invoke<string>("import_texture", { packDir, sourcePath, rel }),
  importJsonFile: (packDir: string, sourcePath: string, rel: string) =>
    invoke<string>("import_json_file", { packDir, sourcePath, rel }),
  copyFile: (srcPath: string, destPath: string) => invoke<string>("copy_file", { srcPath, destPath }),
  deletePackFile: (packDir: string, rel: string) => invoke<string>("delete_pack_file", { packDir, rel }),
  openEditorWindow: (kind: "texture" | "model", packDir: string, rel: string) =>
    invoke<string>("open_editor_window", { kind, packDir, rel }),
  pickScreenColor: () => invoke<ScreenPick>("pick_screen_color"),
  exportZip: (packDir: string, rels: string[], destZip: string) =>
    invoke<ExportZipResult>("export_zip", { packDir, rels, destZip }),
  launchBlockbenchFile: (path: string) => invoke<string>("launch_blockbench_file", { path }),

  scanPack: (packDir: string) => invoke<InspectRow[]>("scan_pack", { packDir }),
  guiCheck: (packDir: string) => invoke<GuiReport>("gui_check", { packDir }),

  listTextures: (packDir: string) => invoke<TextureEntry[]>("list_textures", { packDir }),
  loadTexture: (path: string) => invoke<TextureData>("load_texture", { path }),
  savePngRgba: (path: string, width: number, height: number, rgbaB64: string) =>
    invoke<void>("save_png_rgba", { path, width, height, rgbaB64 }),
  resizeAllPack: (packDir: string, fromRes: number, toRes: number) =>
    invoke<ResizeResult>("resize_all_pack", { packDir, fromRes, toRes }),
  resizeSelected: (packDir: string, rel: string, fromRes: number, toRes: number) =>
    invoke<string>("resize_selected", { packDir, rel, fromRes, toRes }),

  listModels: (folder: string) => invoke<string[]>("list_models", { folder }),
  readText: (path: string) => invoke<string>("read_text", { path }),
  writeText: (path: string, content: string, prettyJson: boolean) =>
    invoke<void>("write_text", { path, content, prettyJson }),
  validateJson: (content: string) => invoke<JsonCheck>("validate_json", { content }),
  remapJsonText: (content: string) => invoke<RemapTextResult>("remap_json_text", { content }),
  remapAllModels: (modelsDir: string) =>
    invoke<RemapAllResult>("remap_all_models", { modelsDir }),

  findBlockbench: () => invoke<string | null>("find_blockbench"),
  launchBlockbench: () => invoke<string>("launch_blockbench"),
  openPath: (path: string, reveal = false) => invoke<void>("open_path", { path, reveal }),
  openFile: (path: string) => invoke<void>("open_file", { path }),
  openUrl: (url: string) => invoke<void>("open_url", { url }),

  // ---------- v3: hygiene & refactoring ----------
  checkReferences: (packDir: string) => invoke<RefReport>("check_references", { packDir }),
  findUnusedTextures: (packDir: string) => invoke<UnusedReport>("find_unused_textures", { packDir }),
  findDuplicateTextures: (packDir: string) => invoke<DupReport>("find_duplicate_textures", { packDir }),
  replaceText: (
    packDir: string,
    find: string,
    replace: string,
    extFilter: string,
    caseSensitive: boolean,
    dryRun: boolean,
  ) => invoke<ReplaceReport>("replace_text", { packDir, find, replace, extFilter, caseSensitive, dryRun }),
  renameTexture: (packDir: string, oldRel: string, newRel: string, dryRun: boolean) =>
    invoke<RenameReport>("rename_texture", { packDir, oldRel, newRel, dryRun }),
  renameFile: (packDir: string, oldRel: string, newRel: string, dryRun: boolean) =>
    invoke<RenameReport>("rename_file", { packDir, oldRel, newRel, dryRun }),

  // ---------- v3: animation sidecars ----------
  readAnimation: (pngPath: string) => invoke<AnimInfo>("read_animation", { pngPath }),
  writeAnimation: (pngPath: string, content: string) => invoke<AnimInfo>("write_animation", { pngPath, content }),

  // ---------- v3: vanilla library ----------
  vanillaStatus: () => invoke<VanillaStatus>("vanilla_status"),
  downloadVanilla: () => invoke<VanillaStatus>("download_vanilla"),
  vanillaAssets: (filter: string) => invoke<string[]>("vanilla_assets", { filter }),
  vanillaAssetB64: (entry: string) => invoke<string>("vanilla_asset_b64", { entry }),
  vanillaOverride: (packDir: string, entry: string) => invoke<string[]>("vanilla_override", { packDir, entry }),

  // ---------- v3: deploy & launchers ----------
  detectLaunchers: () => invoke<LauncherTarget[]>("detect_launchers"),
  deployPack: (resourcepacksDir: string, zipPath: string) =>
    invoke<string>("deploy_pack", { resourcepacksDir, zipPath }),
  resolveResourcepacks: (path: string) => invoke<string>("resolve_resourcepacks", { path }),
  unpackZip: (zipPath: string) => invoke<string>("unpack_zip", { zipPath }),

  // ---------- v3: pack metadata / icon / preview ----------
  readPackMeta: (packDir: string) => invoke<PackMetaInfo>("read_pack_meta", { packDir }),
  writePackMeta: (packDir: string, description: string, minFormat: number, maxFormat: number | null) =>
    invoke<string>("write_pack_meta", { packDir, description, minFormat, maxFormat }),
  setPackIcon: (packDir: string, sourcePng: string) => invoke<string>("set_pack_icon", { packDir, sourcePng }),
  previewModel: (packDir: string, modelRel: string) => invoke<ModelInfo>("preview_model", { packDir, modelRel }),
  listAllModels: (packDir: string) => invoke<ModelListing>("list_all_models", { packDir }),
  readModelSource: (packDir: string, modelRel: string) => invoke<ModelSource>("read_model_source", { packDir, modelRel }),
  isLegacyPack: (packDir: string) => invoke<boolean>("pack_is_legacy", { packDir }),
};

// ---------- Cross-window sync ----------

export type PackChanged = { rel: string; kind: string; from: string };

/** Tell every window that a file in the pack was saved (pop-out editors stay in sync). */
export async function emitPackChanged(rel: string, kind: "texture" | "model"): Promise<void> {
  try {
    await emit("pack-changed", { rel, kind, from: myWindowLabel() });
  } catch {
    /* event bus unavailable (tests) — ignore */
  }
}

export function myWindowLabel(): string {
  try {
    return getCurrentWindow().label;
  } catch {
    return "";
  }
}

// ---------- App / dialogs ----------

export async function getAppVersion(): Promise<string> {
  try {
    return await getVersion();
  } catch {
    return "";
  }
}

export async function pickFolder(title: string): Promise<string | null> {
  const res = await open({ directory: true, multiple: false, title });
  return typeof res === "string" ? res : null;
}

export async function pickPng(title: string): Promise<string | null> {
  const res = await open({
    directory: false,
    multiple: false,
    title,
    filters: [{ name: "PNG image", extensions: ["png"] }],
  });
  return typeof res === "string" ? res : null;
}

export async function pickJsonFile(title: string): Promise<string | null> {
  const res = await open({
    directory: false,
    multiple: false,
    title,
    filters: [{ name: "JSON model", extensions: ["json"] }],
  });
  return typeof res === "string" ? res : null;
}

/** Save-dialog returning the destination path chosen by the user (null when cancelled). */
export async function pickSavePath(title: string, defaultName: string, ext?: string): Promise<string | null> {
  const res = await save({
    title,
    defaultPath: defaultName,
    filters: ext ? [{ name: `${ext.toUpperCase()} file`, extensions: [ext] }] : undefined,
  });
  return typeof res === "string" ? res : null;
}

// ---------- Small helpers ----------

export function errText(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  try {
    return JSON.stringify(e);
  } catch {
    return String(e);
  }
}

export function baseName(p: string): string {
  const trimmed = p.replace(/[\\/]+$/, "");
  const parts = trimmed.split(/[\\/]/);
  return parts[parts.length - 1] || trimmed;
}

export function parentDir(p: string): string {
  const trimmed = p.replace(/[\\/]+$/, "");
  const idx = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"));
  return idx > 0 ? trimmed.slice(0, idx) : trimmed;
}

export function joinPath(dir: string, rel: string): string {
  const sep = dir.includes("\\") ? "\\" : "/";
  return dir.replace(/[\\/]+$/, "") + sep + rel.replace(/[\\/]+/g, sep);
}

export function fmtBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0 B";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function fmtNumber(n: number): string {
  return n.toLocaleString("en-US");
}
