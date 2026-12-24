import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { listen } from "@tauri-apps/api/event";
import { api, baseName, errText, getAppVersion, pickFolder, type Config, type PackSummary, type ValidateResult } from "./api";

export type PageId =
  | "home"
  | "create"
  | "version"
  | "dashboard"
  | "workflow"
  | "tools"
  | "validate"
  | "textures"
  | "models"
  | "inspector"
  | "gui"
  | "repair"
  | "backups"
  | "template"
  | "guide"
  | "about"
  | "editor"
  | "hygiene"
  | "vanilla"
  | "deploy";

// ---- v4: jobs (guided mode) ----

export type JobKind = "migrate" | "create" | "edit" | "validate" | "version";

export type JobDef = {
  kind: JobKind;
  title: string;
  short: string;
  /** first page opened when the job starts */
  page: PageId;
  /** pages shown in the guided sidebar, in order */
  pages: PageId[];
};

export const JOBS: Record<JobKind, JobDef> = {
  migrate: {
    kind: "migrate",
    title: "Migrate an older pack",
    short: "Migrate",
    page: "workflow",
    pages: ["workflow", "validate", "textures", "models", "deploy"],
  },
  create: {
    kind: "create",
    title: "Create a new pack",
    short: "Create",
    page: "create",
    pages: ["create", "textures", "models", "validate", "deploy"],
  },
  edit: {
    kind: "edit",
    title: "Open and edit a pack",
    short: "Edit",
    page: "dashboard",
    pages: ["dashboard", "textures", "editor", "models", "gui", "hygiene", "validate", "vanilla", "deploy"],
  },
  validate: {
    kind: "validate",
    title: "Validate a pack",
    short: "Validate",
    page: "validate",
    pages: ["validate", "repair", "hygiene"],
  },
  version: {
    kind: "version",
    title: "Change a pack's version",
    short: "Version",
    page: "version",
    pages: ["version", "deploy"],
  },
};

export type JobAction = { label: string; primary?: boolean; run: () => void | Promise<void> };
export type JobDone = { title: string; message?: string; actions: JobAction[] };

export type LogKind = "info" | "ok" | "warn" | "error" | "cmd";
export type LogLine = { id: number; time: string; kind: LogKind; text: string };

export type ConfirmOptions = {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
};

export type ToastKind = "ok" | "error" | "info";
export type Toast = { id: number; text: string; kind: ToastKind };

export type UpdateStatus = "idle" | "checking" | "available" | "downloading" | "installing" | "uptodate" | "error";
export type UpdateInfo = {
  status: UpdateStatus;
  version?: string;
  notes?: string;
  date?: string;
  /** Download progress in percent, or null when the server sent no content length. */
  progress?: number | null;
  error?: string;
};

const DEFAULT_CONFIG: Config = {
  last_pack: "",
  dark_mode: true,
  welcome_seen: false,
  auto_check_updates: true,
  skip_version: "",
  custom_resourcepacks: "",
  advanced_mode: false,
  recent_packs: [],
  recent_colors: [],
};

type StudioContextValue = {
  page: PageId;
  navigate: (page: PageId) => void;

  config: Config | null;
  updateConfig: (patch: Partial<Config>) => void;
  dark: boolean;
  toggleTheme: () => void;

  packDir: string;
  setPackDir: (dir: string) => void;
  selectPack: () => Promise<void>;
  /** Selected/imported pack, with an "what do you want to do?" prompt shown to the user. */
  importPack: (dir: string) => void;
  unloadPack: () => void;
  intentPack: { dir: string; name: string; legacy: boolean } | null;
  dismissIntent: (action?: "browse" | "migrate") => void;

  summary: PackSummary | null;
  summaryLoading: boolean;
  refreshSummary: () => Promise<void>;

  validation: ValidateResult | null;
  validationLoading: boolean;
  runValidate: (dir?: string) => Promise<ValidateResult | null>;

  log: LogLine[];
  addLog: (text: string, kind?: LogKind) => void;
  clearLog: () => void;

  status: string;
  setStatus: (text: string) => void;
  busy: boolean;
  run: <T>(label: string, fn: () => Promise<T>) => Promise<T | undefined>;

  confirmReq: ConfirmOptions | null;
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
  resolveConfirm: (ok: boolean) => void;

  toast: Toast | null;
  showToast: (text: string, kind?: ToastKind) => void;

  welcomeOpen: boolean;
  openWelcome: () => void;
  closeWelcome: () => void;

  // ---- v4: jobs / guided mode ----
  /** Advanced mode: full sidebar with every tool (persisted as config.advanced_mode). */
  advanced: boolean;
  setAdvanced: (value: boolean) => void;
  /** Active job (guided mode) or null on the Home screen / in advanced mode. */
  job: JobKind | null;
  startJob: (kind: JobKind) => void;
  exitJob: () => void;
  /** Job-complete dialog: contextual next steps shown when a job finishes. */
  jobDone: JobDone | null;
  completeJob: (done: JobDone) => void;
  dismissJobDone: () => void;

  /** Texture the Browser asked the Texture Editor to open (pack-relative), cleared once consumed. */
  pendingTexture: string | null;
  setPendingTexture: (rel: string | null) => void;

  appVersion: string;
  update: UpdateInfo;
  checkForUpdates: (silent?: boolean) => Promise<void>;
  installUpdate: () => Promise<void>;
  skipUpdate: () => void;
  dismissUpdate: () => void;
};

const StudioContext = createContext<StudioContextValue | null>(null);

function clock(): string {
  return new Date().toLocaleTimeString("en-GB", { hour12: false });
}

export function StudioProvider({ children }: { children: ReactNode }) {
  const [page, setPage] = useState<PageId>("home");
  const [config, setConfig] = useState<Config | null>(null);
  const [packDir, setPackDirState] = useState("");
  const [summary, setSummary] = useState<PackSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [validation, setValidation] = useState<ValidateResult | null>(null);
  const [validationLoading, setValidationLoading] = useState(false);
  const [log, setLog] = useState<LogLine[]>([]);
  const [status, setStatus] = useState("Ready");
  const [busyCount, setBusyCount] = useState(0);
  const [confirmReq, setConfirmReq] = useState<ConfirmOptions | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [pendingTexture, setPendingTexture] = useState<string | null>(null);
  const [job, setJob] = useState<JobKind | null>(null);
  const [jobDone, setJobDone] = useState<JobDone | null>(null);
  const [intentPack, setIntentPack] = useState<{ dir: string; name: string; legacy: boolean } | null>(null);
  const [appVersion, setAppVersion] = useState("");
  const [update, setUpdate] = useState<UpdateInfo>({ status: "idle" });

  const idRef = useRef(1);
  const configRef = useRef<Config | null>(null);
  const packDirRef = useRef("");
  const jobRef = useRef<JobKind | null>(null);
  const confirmResolver = useRef<((ok: boolean) => void) | null>(null);
  const toastTimer = useRef<number | null>(null);
  const updateRef = useRef<Update | null>(null);
  const autoCheckedRef = useRef(false);
  const appVersionRef = useRef("");

  const addLog = useCallback((text: string, kind: LogKind = "info") => {
    const line: LogLine = { id: idRef.current++, time: clock(), kind, text };
    setLog((prev) => [...prev.slice(-499), line]);
  }, []);

  const showToast = useCallback((text: string, kind: ToastKind = "info") => {
    setToast({ id: idRef.current++, text, kind });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4500);
  }, []);

  const updateConfig = useCallback(
    (patch: Partial<Config>) => {
      const next: Config = { ...(configRef.current ?? DEFAULT_CONFIG), ...patch };
      configRef.current = next;
      setConfig(next);
      api.saveConfig(next).catch((e) => addLog(`Could not save settings: ${errText(e)}`, "warn"));
    },
    [addLog],
  );

  // ---- initial load ----
  useEffect(() => {
    api
      .getConfig()
      .then((cfg) => {
        configRef.current = cfg;
        setConfig(cfg);
        // A pop-out editor window carries its pack in the URL (pack=…) — it must not overwrite last_pack.
        const urlPack = new URLSearchParams(window.location.search).get("pack") ?? "";
        const initial = urlPack || cfg.last_pack;
        if (initial) {
          const clean = initial.replace(/[\\/]+$/, "");
          packDirRef.current = clean;
          setPackDirState(clean);
        }
        if (!cfg.welcome_seen && !urlPack) setWelcomeOpen(true);
      })
      .catch((e) => {
        addLog(`Could not load settings: ${errText(e)}`, "warn");
        configRef.current = DEFAULT_CONFIG;
        setConfig(DEFAULT_CONFIG);
      });
  }, [addLog]);

  const dark = config?.dark_mode ?? true;
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);

  // ---- analyze when the pack changes ----
  useEffect(() => {
    if (!packDir) {
      setSummary(null);
      setValidation(null);
      return;
    }
    let cancelled = false;
    setValidation(null);
    setSummaryLoading(true);
    setStatus(`Scanning ${baseName(packDir)} …`);
    api
      .analyzePack(packDir)
      .then((s) => {
        if (cancelled) return;
        setSummary(s);
        setStatus("Ready");
      })
      .catch((e) => {
        if (cancelled) return;
        addLog(`Could not analyse pack: ${errText(e)}`, "error");
        setStatus("Could not analyse the selected pack");
      })
      .finally(() => {
        if (!cancelled) setSummaryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [packDir, addLog]);

  const refreshSummary = useCallback(async () => {
    const dir = packDirRef.current;
    if (!dir) return;
    try {
      const s = await api.analyzePack(dir);
      setSummary(s);
    } catch (e) {
      addLog(`Could not analyse pack: ${errText(e)}`, "error");
    }
  }, [addLog]);

  // Another window (pop-out editor) saved a file: refresh the summary and note it in the log.
  useEffect(() => {
    let un: (() => void) | undefined;
    let cancelled = false;
    listen<{ rel: string; kind: string; from: string }>("pack-changed", (ev) => {
      const p = ev.payload;
      if (!p) return;
      void refreshSummary();
      addLog(`Updated in another window: ${p.rel}`, "info");
    })
      .then((fn) => {
        if (cancelled) fn();
        else un = fn;
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      un?.();
    };
  }, [refreshSummary, addLog]);

  const applyPackDir = useCallback(
    (dir: string) => {
      const clean = dir.replace(/[\\/]+$/, "");
      packDirRef.current = clean;
      setPackDirState(clean);
      if (!clean) {
        updateConfig({ last_pack: "" });
        return;
      }
      const recent = configRef.current?.recent_packs ?? [];
      const nextRecent = [clean, ...recent.filter((p) => p !== clean)].slice(0, 8);
      updateConfig({ last_pack: clean, recent_packs: nextRecent });
    },
    [updateConfig],
  );

  const setPackDir = useCallback(
    (dir: string) => {
      applyPackDir(dir);
      addLog(`Pack selected: ${dir}`, "cmd");
      setStatus(`Pack selected: ${baseName(dir)}`);
    },
    [applyPackDir, addLog],
  );

  // Every import asks the user what they want to do with the pack (browse, migrate, close).
  const importPack = useCallback(
    (dir: string) => {
      applyPackDir(dir);
      addLog(`Pack selected: ${dir}`, "cmd");
      setStatus(`Pack selected: ${baseName(dir)}`);
      // In a guided job the job itself states the intent, so no "what do you want to do?" prompt.
      if (jobRef.current) return;
      api
        .isLegacyPack(dir)
        .then((legacy) => setIntentPack({ dir, name: baseName(dir), legacy }))
        .catch(() => setIntentPack({ dir, name: baseName(dir), legacy: false }));
    },
    [applyPackDir, addLog],
  );

  const dismissIntent = useCallback((action?: "browse" | "migrate") => {
    setIntentPack(null);
    if (action === "migrate") setPage("workflow");
  }, []);

  const unloadPack = useCallback(() => {
    applyPackDir("");
    setSummary(null);
    setValidation(null);
    setIntentPack(null);
    addLog("Pack closed", "info");
    setStatus("No pack loaded");
  }, [applyPackDir, addLog]);

  const selectPack = useCallback(async () => {
    try {
      const dir = await pickFolder("Select a Minecraft resource pack folder");
      if (!dir) return;
      importPack(dir);
    } catch (e) {
      showToast(errText(e), "error");
    }
  }, [importPack, showToast]);

  const run = useCallback(
    async <T,>(label: string, fn: () => Promise<T>): Promise<T | undefined> => {
      setBusyCount((c) => c + 1);
      setStatus(label);
      try {
        return await fn();
      } catch (e) {
        const msg = errText(e);
        addLog(`Error: ${msg}`, "error");
        showToast(msg, "error");
        setStatus("Error — see the log");
        return undefined;
      } finally {
        setBusyCount((c) => Math.max(0, c - 1));
      }
    },
    [addLog, showToast],
  );

  const runValidate = useCallback(
    async (dir?: string): Promise<ValidateResult | null> => {
      const target = dir ?? packDirRef.current;
      if (!target) {
        showToast("Select a pack folder first", "error");
        return null;
      }
      addLog(`Validating ${target} …`, "cmd");
      setValidationLoading(true);
      try {
        const res = await run("Validating pack…", async () => {
          const r = await api.validatePack(target);
          if (target === packDirRef.current) {
            setValidation(r);
            setSummary((prev) =>
              prev
                ? {
                    ...prev,
                    errors: r.errors,
                    warnings: r.warnings,
                    files: r.files,
                    pngs: r.pngs,
                    healthy: r.errors === 0,
                  }
                : prev,
            );
          }
          addLog(r.summary, r.errors > 0 ? "error" : r.warnings > 0 ? "warn" : "ok");
          setStatus(
            r.errors > 0
              ? `Validation: ${r.errors} error(s), ${r.warnings} warning(s)`
              : `Validation passed — ${r.warnings} warning(s)`,
          );
          return r;
        });
        if (res && jobRef.current === "validate") {
          const clean = res.errors === 0;
          setJobDone({
            title: clean ? "Validation passed" : "Validation found problems",
            message: clean
              ? `${res.warnings} warning(s) and no errors — the pack looks healthy.`
              : `${res.errors} error(s) and ${res.warnings} warning(s) need attention.`,
            actions: clean
              ? [
                  { label: "Open the editors", run: () => setPage("textures") },
                  { label: "Export & deploy", primary: true, run: () => setPage("deploy") },
                ]
              : [
                  { label: "Open the editors", run: () => setPage("textures") },
                  { label: "Review & repair", primary: true, run: () => setPage("repair") },
                ],
          });
        }
        return res ?? null;
      } finally {
        setValidationLoading(false);
      }
    },
    [addLog, run, showToast],
  );

  const confirm = useCallback(
    (opts: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        confirmResolver.current = resolve;
        setConfirmReq(opts);
      }),
    [],
  );

  const resolveConfirm = useCallback((ok: boolean) => {
    setConfirmReq(null);
    confirmResolver.current?.(ok);
    confirmResolver.current = null;
  }, []);

  const navigate = useCallback((p: PageId) => setPage(p), []);

  const setAdvanced = useCallback(
    (value: boolean) => {
      updateConfig({ advanced_mode: value });
    },
    [updateConfig],
  );

  const startJob = useCallback(
    (kind: JobKind) => {
      jobRef.current = kind;
      setJob(kind);
      // a job always opens in guided mode
      if (configRef.current?.advanced_mode) updateConfig({ advanced_mode: false });
      setPage(JOBS[kind].page);
      addLog(`Job started: ${JOBS[kind].title}`, "cmd");
    },
    [addLog, updateConfig],
  );

  const exitJob = useCallback(() => {
    jobRef.current = null;
    setJob(null);
    setPage("home");
  }, []);

  const completeJob = useCallback((done: JobDone) => setJobDone(done), []);
  const dismissJobDone = useCallback(() => setJobDone(null), []);

  const toggleTheme = useCallback(() => {
    updateConfig({ dark_mode: !(configRef.current?.dark_mode ?? true) });
  }, [updateConfig]);

  const openWelcome = useCallback(() => setWelcomeOpen(true), []);
  const closeWelcome = useCallback(() => {
    setWelcomeOpen(false);
    updateConfig({ welcome_seen: true });
  }, [updateConfig]);

  const clearLog = useCallback(() => setLog([]), []);

  // ---- app version + updates (GitHub Releases updater) ----
  useEffect(() => {
    getAppVersion().then((v) => {
      appVersionRef.current = v;
      setAppVersion(v);
    });
  }, []);

  const checkForUpdates = useCallback(
    async (silent = false) => {
      if (!silent) {
        setUpdate((prev) => (prev.status === "downloading" || prev.status === "installing" ? prev : { status: "checking" }));
        setStatus("Checking for updates…");
      }
      try {
        const found = await check();
        if (found) {
          // A version skipped from the startup prompt is ignored until the next version appears.
          if (silent && configRef.current?.skip_version && configRef.current.skip_version === found.version) {
            found.close().catch(() => undefined);
            setUpdate({ status: "idle" });
            return;
          }
          updateRef.current = found;
          setUpdate({ status: "available", version: found.version, notes: found.body ?? "", date: found.date });
          addLog(`Update available: v${found.version}`, "info");
          if (!silent) setStatus(`Update available: v${found.version}`);
        } else {
          updateRef.current = null;
          setUpdate({ status: "uptodate" });
          if (!silent) {
            setStatus(`Up to date — v${appVersionRef.current || "?"} is the latest version`);
            showToast("You're on the latest version", "ok");
          }
        }
      } catch (e) {
        const msg = errText(e);
        if (silent) {
          setUpdate((prev) => (prev.status === "checking" ? { status: "idle" } : prev));
        } else {
          setUpdate({ status: "error", error: msg });
          setStatus("Update check failed");
          showToast(`Update check failed: ${msg}`, "error");
        }
      }
    },
    [addLog, setStatus, showToast],
  );

  const installUpdate = useCallback(async () => {
    const found = updateRef.current;
    if (!found) return;
    if (configRef.current?.skip_version) updateConfig({ skip_version: "" });
    setUpdate((prev) => ({ ...prev, status: "downloading", progress: 0 }));
    setStatus(`Downloading update v${found.version}…`);
    let total = 0;
    let done = 0;
    try {
      await found.downloadAndInstall((event) => {
        if (event.event === "Started") {
          total = event.data.contentLength ?? 0;
        } else if (event.event === "Progress") {
          done += event.data.chunkLength;
          const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : null;
          setUpdate((prev) => ({ ...prev, status: "downloading", progress: pct }));
        } else if (event.event === "Finished") {
          setUpdate((prev) => ({ ...prev, status: "installing", progress: 100 }));
        }
      });
      addLog(`Update v${found.version} installed — restarting`, "ok");
      setStatus(`Update installed — restarting to v${found.version}`);
      try {
        await relaunch();
      } catch {
        /* on Windows the installer may already have restarted the app */
      }
    } catch (e) {
      const msg = errText(e);
      addLog(`Update failed: ${msg}`, "error");
      setUpdate({ status: "error", version: found.version, error: msg });
      setStatus("Update failed");
      showToast(`Update failed: ${msg}`, "error");
    }
  }, [addLog, setStatus, showToast, updateConfig]);

  const skipUpdate = useCallback(() => {
    const version = updateRef.current?.version ?? update.version;
    if (version) {
      updateConfig({ skip_version: version });
      addLog(`Skipped update v${version} — you'll be notified about later versions`, "info");
      showToast(`Skipped v${version} — later versions will still be offered`, "info");
    }
    updateRef.current?.close().catch(() => undefined);
    updateRef.current = null;
    setUpdate({ status: "idle" });
  }, [addLog, showToast, update.version, updateConfig]);

  const dismissUpdate = useCallback(() => {
    updateRef.current?.close().catch(() => undefined);
    updateRef.current = null;
    setUpdate({ status: "idle" });
  }, []);

  // Silent check a couple of seconds after startup (once), unless disabled in settings.
  const configLoaded = config !== null;
  useEffect(() => {
    if (!configLoaded || autoCheckedRef.current) return;
    autoCheckedRef.current = true;
    if (configRef.current?.auto_check_updates === false) return;
    window.setTimeout(() => {
      void checkForUpdates(true);
    }, 2000);
  }, [configLoaded, checkForUpdates]);

  const value = useMemo<StudioContextValue>(
    () => ({
      page,
      navigate,
      config,
      updateConfig,
      dark,
      toggleTheme,
      packDir,
      setPackDir,
      selectPack,
      importPack,
      unloadPack,
      intentPack,
      dismissIntent,
      summary,
      summaryLoading,
      refreshSummary,
      validation,
      validationLoading,
      runValidate,
      log,
      addLog,
      clearLog,
      status,
      setStatus,
      busy: busyCount > 0,
      run,
      confirmReq,
      confirm,
      resolveConfirm,
      toast,
      showToast,
      welcomeOpen,
      openWelcome,
      closeWelcome,
      pendingTexture,
      setPendingTexture,
      advanced: config?.advanced_mode ?? false,
      setAdvanced,
      job,
      startJob,
      exitJob,
      jobDone,
      completeJob,
      dismissJobDone,
      appVersion,
      update,
      checkForUpdates,
      installUpdate,
      skipUpdate,
      dismissUpdate,
    }),
    [
      page, navigate, config, updateConfig, dark, toggleTheme, packDir, setPackDir, selectPack,
      importPack, unloadPack, intentPack, dismissIntent, summary, summaryLoading, refreshSummary, validation, validationLoading, runValidate,
      log, addLog, clearLog, status, busyCount, run, confirmReq, confirm, resolveConfirm,
      toast, showToast, welcomeOpen, openWelcome, closeWelcome, pendingTexture, setAdvanced,
      job, startJob, exitJob, jobDone, completeJob, dismissJobDone, updateConfig,
      appVersion, update, checkForUpdates, installUpdate, skipUpdate, dismissUpdate,
    ],
  );

  return <StudioContext.Provider value={value}>{children}</StudioContext.Provider>;
}

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error("useStudio must be used inside StudioProvider");
  return ctx;
}
