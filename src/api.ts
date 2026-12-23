import { invoke } from "@tauri-apps/api/core";
import { getVersion } from "@tauri-apps/api/app";
import { open } from "@tauri-apps/plugin-dialog";

// ---------- Types mirrored from the Rust structs ----------

export type Config = {
  last_pack: string;
  dark_mode: boolean;
  welcome_seen: boolean;
  auto_check_updates: boolean;
  skip_version: string;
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
};

export type MigrateResult = {
  outDir: string;
  zipPath: string;
  reportPath: string;
  stats: MigrateStats;
  unresolved: string[];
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

// ---------- Command wrappers ----------

export const api = {
  getConfig: () => invoke<Config>("get_config"),
  saveConfig: (config: Config) => invoke<void>("save_config", { config }),

  analyzePack: (packDir: string) => invoke<PackSummary>("analyze_pack", { packDir }),
  validatePack: (packDir: string) => invoke<ValidateResult>("validate_pack", { packDir }),
  migratePack: (sourceDir: string, outputDir?: string | null) =>
    invoke<MigrateResult>("migrate_pack", { sourceDir, outputDir: outputDir ?? null }),
  exportPack: (packDir: string) => invoke<ExportResult>("export_pack", { packDir }),
  repairPack: (packDir: string) => invoke<RepairResult>("repair_pack", { packDir }),
  diffPacks: (oldDir: string, newDir: string) => invoke<DiffResult>("diff_packs", { oldDir, newDir }),

  listBackups: (packDir: string) => invoke<BackupEntry[]>("list_backups", { packDir }),
  restoreBackup: (zipPath: string, packDir: string) =>
    invoke<string>("restore_backup", { zipPath, packDir }),

  createTemplatePack: (parentDir: string, name: string, resolution: number) =>
    invoke<string>("create_template_pack", { parentDir, name, resolution }),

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
};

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
