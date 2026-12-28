window.__ModuleLoader__.load({
  id: '@qwqbig/dsh-archive-delete',
  factory: function(require) {
    var module = {exports: {}}; var exports = module.exports;
"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/client.tsx
var client_exports = {};
__export(client_exports, {
  createArchiveApi: () => createArchiveApi,
  startClient: () => startClient
});
module.exports = __toCommonJS(client_exports);
var import_react3 = require("react");

// src/host-versions.json
var host_versions_default = [
  "0.2.1-rc.3",
  "0.2.1-rc.5",
  "0.2.2-rc.3",
  "0.2.2-rc.5",
  "0.3.0-rc.1",
  "0.3.0-rc.4",
  "0.3.0-rc.5",
  "0.4.0-rc.1"
];

// src/contracts.ts
var PACKAGE_NAME = "@qwqbig/dsh-archive-delete";
var API_PATH = "/api/dsh-archive-delete";
var SUPPORTED_DSH_VERSIONS = Object.freeze(host_versions_default);
var SUPPORTED_DSH_VERSION = SUPPORTED_DSH_VERSIONS[0];
var SUPPORTED_DSH_VERSION_LABEL = SUPPORTED_DSH_VERSIONS.join(" / ");
function isSupportedDshVersion(version) {
  return SUPPORTED_DSH_VERSIONS.includes(version);
}
var ArchiveError = class extends Error {
  constructor(code, message, mutationOutcome) {
    super(message);
    this.code = code;
    this.mutationOutcome = mutationOutcome;
    this.name = "ArchiveError";
  }
};

// src/client-state.ts
var PAGE_SIZE = 100;
var ClientTransportError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "ClientTransportError";
  }
};
var ClientUnconfirmedMutationError = class extends ClientTransportError {
  constructor(code, message) {
    super(message);
    this.code = code;
    this.name = "ClientUnconfirmedMutationError";
  }
};
function pageItems(items, page) {
  return items.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
}
function sizeOrder(rows) {
  const ordered = /* @__PURE__ */ new WeakMap();
  return (overview, sort) => {
    const items = rows(overview);
    if (sort === "default") return items;
    const previous = ordered.get(overview);
    if (previous) return previous;
    const sorted = items.toSorted((a, b) => b.sizeBytes - a.sizeBytes);
    ordered.set(overview, sorted);
    return sorted;
  };
}
var archivedRows = sizeOrder((overview) => overview.archived);
var trashRows = sizeOrder((overview) => overview.trash);
function pageCount(state) {
  return state.tab === "storage" ? 1 : Math.max(1, Math.ceil((state.overview?.[state.tab].length ?? 0) / PAGE_SIZE));
}
function selectableIds(state) {
  if (!state.overview || state.tab === "storage") return [];
  return state.tab === "archived" ? pageItems(archivedRows(state.overview, state.sort), state.page).filter((item) => !item.pending).map((item) => item.id) : pageItems(trashRows(state.overview, state.sort), state.page).map((item) => item.id);
}
function visibleSelection(state) {
  const visible = new Set(selectableIds(state));
  return state.selected.filter((id) => visible.has(id));
}
function canExecutePreview(preview, now = Date.now()) {
  return preview !== null && preview.expiresAt > now && preview.items.some((item) => item.disposition !== "blocked");
}
var ArchiveClientController = class {
  constructor(api, createId = () => globalThis.crypto.randomUUID(), now = () => Date.now()) {
    this.api = api;
    this.createId = createId;
    this.now = now;
  }
  state = {
    open: false,
    tab: "archived",
    page: 0,
    sort: "default",
    overview: null,
    selected: [],
    pendingMenuId: null,
    loading: false,
    busy: false,
    preview: null,
    result: null,
    error: null,
    uncertainRequest: false,
    storage: { workspaceId: "", scanning: false, result: null, error: null, cancelled: false }
  };
  listeners = /* @__PURE__ */ new Set();
  loadGeneration = 0;
  previewGeneration = 0;
  openGeneration = 0;
  scanGeneration = 0;
  scanAbort = null;
  disposed = false;
  uncertainMutation = null;
  knownTitles = /* @__PURE__ */ new Map();
  getSnapshot = () => this.state;
  get storageAvailable() {
    return typeof this.api.storage === "function";
  }
  setMaintenance = (maintenance) => {
    if (maintenance) this.previewGeneration++;
    this.update({ maintenance, ...maintenance ? { preview: null, selected: [], pendingMenuId: null, loading: false } : {} });
  };
  subscribe = (listener) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  update(patch) {
    if (this.disposed) return;
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }
  async open(sessionId) {
    const generation = ++this.openGeneration;
    const navigation = ++this.previewGeneration;
    this.cancelStorage();
    this.update({ open: true, tab: "archived", page: 0, selected: [], pendingMenuId: null, preview: null, error: this.uncertainMutation ? this.state.error : null });
    const published = await this.refresh();
    if (!sessionId || published !== this.loadGeneration || generation !== this.openGeneration || navigation !== this.previewGeneration || !this.state.open || this.state.maintenance || this.state.busy || this.uncertainMutation || this.state.error || !this.state.overview?.support.supported) return;
    const archived = archivedRows(this.state.overview, this.state.sort);
    const index = archived.findIndex((item) => item.id === sessionId);
    if (index < 0) return;
    const page = Math.floor(index / PAGE_SIZE);
    if (archived[index].pending) {
      this.update({ page, pendingMenuId: sessionId });
      return;
    }
    this.update({ page, selected: [sessionId] });
    await this.preview("trash", [sessionId]);
  }
  close = () => {
    this.openGeneration++;
    this.previewGeneration++;
    this.cancelStorage();
    this.update({ open: false, preview: null, selected: [], pendingMenuId: null, loading: false });
  };
  setTab = (tab) => {
    if (this.state.busy || this.state.loading || this.uncertainMutation || this.state.tab === tab) return;
    this.previewGeneration++;
    this.cancelStorage();
    this.update({ tab, page: 0, selected: [], pendingMenuId: null, preview: null, error: null });
  };
  setSort = (sort) => {
    if (this.state.busy || this.state.loading || this.uncertainMutation || this.state.tab === "storage" || !["default", "size-desc"].includes(sort) || this.state.sort === sort) return;
    this.previewGeneration++;
    this.update({ sort, page: 0, selected: [], pendingMenuId: null, preview: null, error: null });
  };
  setStorageWorkspace = (workspaceId) => {
    if (!this.state.open || this.state.tab !== "storage" || this.state.storage.workspaceId === workspaceId || workspaceId !== "" && !this.state.overview?.storageWorkspaces?.some((item) => item.id === workspaceId)) return;
    this.cancelStorage();
    this.update({ storage: { workspaceId, scanning: false, result: null, error: null, cancelled: false } });
  };
  /** Read-only scans have their own lifetime and cannot create or resolve mutations. */
  async scanStorage(scope) {
    if (this.disposed || !this.state.open || this.state.tab !== "storage" || !this.api.storage || !this.state.overview?.support.supported) return;
    const workspaceId = scope === "workspace" ? this.state.storage.workspaceId : void 0;
    if (scope === "workspace" && (!workspaceId || !this.state.overview.storageWorkspaces?.some((item) => item.id === workspaceId))) return;
    this.cancelStorage();
    const generation = ++this.scanGeneration;
    const abort = new AbortController();
    this.scanAbort = abort;
    const previous = this.state.storage.result;
    const result = previous?.scope === scope && previous.workspaceId === workspaceId ? previous : null;
    this.update({ storage: { ...this.state.storage, scanning: true, result, error: null, cancelled: false } });
    try {
      const result2 = await this.api.storage(workspaceId, abort.signal);
      if (generation !== this.scanGeneration || abort.signal.aborted || this.disposed || !this.state.open || this.state.tab !== "storage") return;
      if (result2.scope !== scope || result2.workspaceId !== workspaceId) throw new ClientTransportError("DSH returned storage details for a different scope.");
      this.scanAbort = null;
      this.update({ storage: { ...this.state.storage, scanning: false, result: result2, error: null } });
    } catch (error) {
      if (generation !== this.scanGeneration || abort.signal.aborted || this.disposed || !this.state.open || this.state.tab !== "storage") return;
      this.scanAbort = null;
      this.update({ storage: { ...this.state.storage, scanning: false, error: this.error(error, false) } });
    }
  }
  cancelStorage = () => {
    this.scanGeneration++;
    this.scanAbort?.abort();
    this.scanAbort = null;
    if (this.state.storage.scanning) this.update({ storage: { ...this.state.storage, scanning: false, cancelled: true } });
  };
  setPage = (page) => {
    if (this.state.busy || this.state.loading || this.uncertainMutation || !Number.isInteger(page)) return;
    const next = Math.max(0, Math.min(page, pageCount(this.state) - 1));
    if (next === this.state.page) return;
    this.previewGeneration++;
    this.update({ page: next, selected: [], pendingMenuId: null, preview: null, error: null });
  };
  toggle = (id) => {
    if (this.state.busy || this.state.loading || this.uncertainMutation || !selectableIds(this.state).includes(id)) return;
    const selected = new Set(visibleSelection(this.state));
    if (selected.has(id)) selected.delete(id);
    else selected.add(id);
    this.update({ selected: [...selected], preview: null });
  };
  selectAll = (selected) => {
    if (this.state.busy || this.state.loading || this.uncertainMutation) return;
    this.update({ selected: selected ? selectableIds(this.state) : [], preview: null });
  };
  /** A caller that navigates after reading can check that its published list is still current. */
  async refresh() {
    const generation = ++this.loadGeneration;
    this.update({ loading: true, pendingMenuId: null });
    try {
      const received = await this.api.list();
      if (generation !== this.loadGeneration || this.disposed) return;
      for (const item of received.archived) this.knownTitles.set(item.id, item.title);
      for (const item of received.trash) {
        this.knownTitles.set(item.id, item.title);
        this.knownTitles.set(item.sessionId, item.title);
      }
      const overview = { ...received, recentResults: received.recentResults.map(this.withKnownTitles) };
      const refreshedResult = overview.recentResults.find((item) => item.operationId === this.state.result?.operationId);
      if (this.state.storage.workspaceId && !overview.storageWorkspaces?.some((item) => item.id === this.state.storage.workspaceId)) {
        this.cancelStorage();
        this.update({ storage: { workspaceId: "", scanning: false, result: null, error: null, cancelled: false } });
      }
      this.update({
        overview,
        ...refreshedResult ? { result: refreshedResult } : {},
        page: Math.min(this.state.page, pageCount({ overview, tab: this.state.tab }) - 1),
        loading: false,
        error: this.uncertainMutation ? this.state.error : null
      });
      this.update({ selected: visibleSelection(this.state) });
      const recovered = this.uncertainMutation ? overview.recentResults.find((item) => item.operationId === this.uncertainMutation?.requestId) : void 0;
      if (recovered) {
        this.uncertainMutation = null;
        this.update({ result: recovered, preview: null, selected: [], error: null, uncertainRequest: false });
      }
      return generation;
    } catch (error) {
      if (generation !== this.loadGeneration || this.disposed) return;
      this.update({ loading: false, error: { ...this.error(error, false), code: "list-failed" } });
    }
  }
  async preview(action, ids = visibleSelection(this.state)) {
    if (this.state.maintenance || this.state.busy || this.state.tab === "storage" || this.uncertainMutation || ids.length === 0) return;
    const generation = ++this.previewGeneration;
    this.update({ loading: true, error: null, preview: null, pendingMenuId: null });
    try {
      const preview = await this.api.preview(action, [...new Set(ids)]);
      if (generation !== this.previewGeneration || !this.state.open || this.state.maintenance || this.disposed) return;
      for (const item of preview.items) if (item.title) this.knownTitles.set(item.id, item.title);
      this.update({ preview, loading: false });
    } catch (error) {
      if (generation !== this.previewGeneration || this.disposed) return;
      this.update({ loading: false, error: this.error(error, false) });
    }
  }
  dismissPreview = () => {
    if (this.state.busy || this.uncertainMutation) return;
    this.previewGeneration++;
    this.update({ preview: null, error: null });
  };
  async confirm() {
    if (this.state.maintenance || this.state.busy || this.state.loading || this.uncertainMutation) return;
    const preview = this.state.preview;
    if (!canExecutePreview(preview, this.now())) {
      this.update({ error: { code: "preview-expired", message: "The preview has expired. Review the selection again.", uncertain: false } });
      return;
    }
    await this.perform({ kind: "execute", previewId: preview.id, requestId: this.createId() });
  }
  async cancelPending(ids) {
    if (this.state.maintenance || this.state.busy || this.uncertainMutation || ids.length === 0) return;
    await this.perform({ kind: "cancel", ids: [...new Set(ids)], requestId: this.createId() });
  }
  /** Cancel the old queued consent before offering a new, explicit confirmation. */
  async reviewPending(id) {
    if (this.state.maintenance || this.disposed || !this.state.open || this.state.busy || this.state.loading || this.uncertainMutation || this.state.tab !== "archived" || !this.state.overview?.support.supported || !pageItems(archivedRows(this.state.overview, this.state.sort), this.state.page).some((item) => item.id === id && item.pending)) return;
    await this.perform({ kind: "cancel", ids: [id], requestId: this.createId(), review: { id, openGeneration: this.openGeneration } });
  }
  async retryUncertain() {
    if (this.state.maintenance || this.state.busy || !this.uncertainMutation) return;
    await this.perform(this.uncertainMutation);
  }
  async retryItem(id) {
    const result = this.state.result ?? this.state.overview?.recentResults[0];
    if (!result || !result.items.some((item) => item.id === id && item.status === "failed")) return;
    if (result.action === "cancel") await this.cancelPending([id]);
    else await this.preview(result.action, [id]);
  }
  async perform(mutation) {
    const wasUnconfirmed = this.uncertainMutation === mutation;
    const navigation = this.previewGeneration;
    this.update({ busy: true, error: null });
    try {
      const result = mutation.kind === "execute" ? await this.api.execute(mutation.previewId, mutation.requestId) : await this.api.cancelPending(mutation.ids, mutation.requestId);
      this.uncertainMutation = null;
      this.update({ busy: false, preview: null, selected: [], result: this.withKnownTitles(result), error: null, uncertainRequest: false });
      const published = await this.refresh();
      if (mutation.kind === "cancel" && mutation.review) {
        const review = mutation.review;
        if (published !== this.loadGeneration || navigation !== this.previewGeneration || this.disposed || review.openGeneration !== this.openGeneration || !this.state.open || this.state.error || this.state.loading || this.uncertainMutation || this.state.tab !== "archived" || !this.state.overview?.support.supported || result.action !== "cancel" || !result.items.some((item) => item.id === review.id && item.status === "cancelled")) return;
        const index = archivedRows(this.state.overview, this.state.sort).findIndex((item) => item.id === review.id && !item.pending);
        if (index < 0) return;
        this.update({ page: Math.floor(index / PAGE_SIZE), selected: [review.id] });
        await this.preview("trash", [review.id]);
      }
    } catch (error) {
      const outcome = error instanceof ArchiveError ? error.mutationOutcome : void 0;
      const uncertain = error instanceof ClientTransportError || outcome === "unconfirmed" || wasUnconfirmed && outcome !== "not-started";
      this.uncertainMutation = uncertain ? mutation : null;
      this.update({ busy: false, error: this.error(error, uncertain), uncertainRequest: uncertain });
    }
  }
  /** Retain readable titles only in this client's memory; durable receipts stay redacted. */
  withKnownTitles = (result) => ({
    ...result,
    items: result.items.map((item) => ({ ...item, title: item.title || this.knownTitles.get(item.id) || "" }))
  });
  error(error, uncertain) {
    if (error instanceof ArchiveError || error instanceof ClientUnconfirmedMutationError) return { code: error.code, message: error.message, uncertain };
    return {
      code: uncertain ? "outcome-unknown" : "request-failed",
      message: error instanceof Error ? error.message : String(error),
      uncertain
    };
  }
  dispose() {
    this.cancelStorage();
    this.disposed = true;
    this.loadGeneration++;
    this.previewGeneration++;
    this.knownTitles.clear();
    this.listeners.clear();
  }
};

// src/client-ui.tsx
var import_react2 = require("react");

// src/update-ui.tsx
var import_react = require("react");

// src/client-format.ts
function formatTimestamp(timestamp, t) {
  const date = new Date(timestamp);
  return Number.isFinite(date.getTime()) ? date.toLocaleString(t("dateLocale")) : "\u2014";
}

// src/update-contracts.ts
var MANUAL_CHECK_INTERVAL_MS = 6e4;
var STABLE_PLUGIN_VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
function stableVersionParts(value) {
  if (typeof value !== "string" || value.length > 64 || !STABLE_PLUGIN_VERSION.test(value)) return;
  const parts = value.split(".").map(Number);
  return parts.every(Number.isSafeInteger) ? parts : void 0;
}
function isNewerVersion(version, previous) {
  const current = STABLE_PLUGIN_VERSION.exec(version);
  const saved = STABLE_PLUGIN_VERSION.exec(previous);
  if (!current || !saved) return false;
  for (let part = 1; part <= 3; part++) {
    const left = current[part];
    const right = saved[part];
    if (left.length !== right.length) return left.length > right.length;
    if (left !== right) return left > right;
  }
  return false;
}

// src/update-ui.tsx
var import_jsx_runtime = require("react/jsx-runtime");
var updateEn = {
  updateTitle: "Plugin updates",
  updateCurrent: "Running {version}",
  updateInstalled: "Installed {version}",
  updateCheck: "Check for updates",
  updateChecking: "Checking GitHub\u2026",
  updateAutomatic: "Checks daily. Confirm an update to install it.",
  updateRegistry: "Update in the Versions section of plugin details.",
  updateGit: "Check for updates in DSH\u2019s Discover tab.",
  updateSourceReload: "The installation source changed. Reopen DSH to refresh update settings.",
  updateManaged: "Use the DSH plugin manager to update this installation.",
  updateRuntime: "Plugin manager needs repair",
  updateRuntimeCheck: "Recheck installation",
  updateRuntimeMissing: "DSH cannot start pnpm. Repair Desktop with the official installer and keep your DSH data folder.",
  updateRuntimeLink: "The primary-runtime link is broken. Check its target or repair Desktop with the official installer.",
  updateCurrentStatus: "This version is up to date.",
  updateUnknownStatus: "The latest version has not been checked.",
  updateAvailable: "{version} is available",
  updateIncompatible: "No verified update is available for this DSH version.",
  updateChecked: "Last checked: {time}",
  updateReview: "Review update",
  updateRelease: "Release details",
  updatePreviousRelease: "Previously found release",
  updateNotes: "What changed",
  updateConfirmTitle: "Install version {version}?",
  updateConfirm: "Confirm upgrade",
  updateCancel: "Cancel",
  updateScope: "Updates this plugin in the current profile. Reopen DSH if prompted after installation.",
  updateInstalling: "Verifying and installing the confirmed update\u2026",
  updateRestart: "The new version is installed. Fully quit DSH and reopen it to finish loading it.",
  updateDone: "The new version is installed and active.",
  updateFailed: "The last attempt to install {version} failed.",
  updateInterrupted: "The last attempt to install {version} was interrupted.",
  updateUnknownOutcome: "Check the installation status to continue. Fully quit and reopen DSH if the result remains unresolved.",
  updateReconcile: "Check installation status",
  updateRetry: "Recheck confirmed request",
  updateUnavailable: "The native update manager is unavailable in this profile.",
  updateBusy: "Finish the current operation before upgrading.",
  updateErrorNetwork: "Could not fetch the release from GitHub.",
  updateErrorTimeout: "The GitHub request timed out.",
  updateManualRetryAt: "You can check GitHub again at {time}.",
  updateNpmVersions: "View {name} on npm",
  updateNpmVersion: "Newer version on npm",
  updateNpmGuide: "Choose a published version that supports DSH {host}. In Plugins \u2192 Add plugin, paste its download link or the full path to the downloaded file.",
  updateNpmDownload: "Download v{version} from npm",
  updateNpmInvalid: "Enter a stable version newer than {version}, using three numbers separated by dots.",
  updateErrorService: "The plugin service could not be reached. Check that the plugin is loaded, then try again.",
  updateErrorRate: "GitHub has limited update requests. Try checking again later.",
  updateErrorChanged: "The release changed. Check again and review the new details.",
  updateErrorIntegrity: "Package verification failed. Check for updates again.",
  updateErrorState: "Update records or the cached package need attention. Check host diagnostics before retrying.",
  updateErrorHost: "The native manager could not complete this upgrade. Check host diagnostics and the installed version.",
  updateErrorGeneric: "The update could not be completed. Check again or inspect the host diagnostics.",
  updateDetails: "Diagnostic code",
  updateAttemptDetails: "Last upgrade diagnostic code",
  updateNoNotes: "This release has no notes.",
  updateWaiting: "Archive changes are paused for this plugin update.",
  updateCheckCompact: "Check",
  updateCheckingCompact: "Checking\u2026",
  updateCurrentCompact: "Up to date",
  updateUnknownCompact: "Not checked",
  updateIncompatibleCompact: "No compatible update",
  updateInstallingCompact: "Installing\u2026",
  updateRestartCompact: "Restart required",
  updateUncertainCompact: "Outcome uncertain",
  updateDoneCompact: "Installed",
  updateErrorCompact: "Check failed",
  updateMore: "Details"
};
var updateZh = {
  updateTitle: "\u63D2\u4EF6\u66F4\u65B0",
  updateCurrent: "\u6B63\u5728\u8FD0\u884C {version}",
  updateInstalled: "\u5DF2\u5B89\u88C5 {version}",
  updateCheck: "\u68C0\u67E5\u66F4\u65B0",
  updateChecking: "\u6B63\u5728\u68C0\u67E5 GitHub\u2026",
  updateAutomatic: "\u6BCF\u5929\u68C0\u67E5\u66F4\u65B0\uFF0C\u786E\u8BA4\u540E\u5B89\u88C5\u3002",
  updateRegistry: "\u5728\u63D2\u4EF6\u8BE6\u60C5\u7684\u300C\u7248\u672C\u300D\u4E2D\u66F4\u65B0\u3002",
  updateGit: "\u5728 DSH\u300C\u53D1\u73B0\u300D\u9875\u68C0\u67E5\u66F4\u65B0\u3002",
  updateSourceReload: "\u5B89\u88C5\u6765\u6E90\u5DF2\u53D8\u66F4\uFF0C\u8BF7\u91CD\u65B0\u6253\u5F00 DSH \u4EE5\u5207\u6362\u66F4\u65B0\u65B9\u5F0F\u3002",
  updateManaged: "\u8BF7\u5728 DSH \u63D2\u4EF6\u7BA1\u7406\u5668\u4E2D\u66F4\u65B0\u3002",
  updateRuntime: "\u63D2\u4EF6\u7BA1\u7406\u5668\u9700\u8981\u4FEE\u590D",
  updateRuntimeCheck: "\u91CD\u65B0\u68C0\u6D4B",
  updateRuntimeMissing: "DSH \u65E0\u6CD5\u542F\u52A8 pnpm\u3002\u8BF7\u7528\u5B98\u65B9\u5B89\u88C5\u5305\u4FEE\u590D\u684C\u9762\u7AEF\uFF0C\u4FDD\u7559\u539F\u6709\u6570\u636E\u76EE\u5F55\u3002",
  updateRuntimeLink: "primary-runtime \u76EE\u5F55\u8054\u63A5\u5DF2\u5931\u6548\u3002\u8BF7\u6838\u5BF9\u76EE\u6807\u76EE\u5F55\uFF0C\u6216\u7528\u5B98\u65B9\u5B89\u88C5\u5305\u4FEE\u590D\u684C\u9762\u7AEF\u3002",
  updateCurrentStatus: "\u5F53\u524D\u7248\u672C\u5DF2\u662F\u6700\u65B0\u3002",
  updateUnknownStatus: "\u5C1A\u672A\u68C0\u67E5\u6700\u65B0\u7248\u672C\u3002",
  updateAvailable: "\u53D1\u73B0\u65B0\u7248\u672C {version}",
  updateIncompatible: "\u6682\u65E0\u5DF2\u9A8C\u8BC1\u517C\u5BB9\u5F53\u524D DSH \u7684\u66F4\u65B0\u3002",
  updateChecked: "\u4E0A\u6B21\u68C0\u67E5\uFF1A{time}",
  updateReview: "\u67E5\u770B\u5E76\u5347\u7EA7",
  updateRelease: "\u53D1\u884C\u8BE6\u60C5",
  updatePreviousRelease: "\u4E0A\u6B21\u67E5\u5230\u7684\u7248\u672C",
  updateNotes: "\u66F4\u65B0\u5185\u5BB9",
  updateConfirmTitle: "\u5B89\u88C5\u7248\u672C {version}\uFF1F",
  updateConfirm: "\u786E\u8BA4\u5347\u7EA7",
  updateCancel: "\u53D6\u6D88",
  updateScope: "\u5347\u7EA7\u5F53\u524D profile \u4E2D\u7684\u63D2\u4EF6\u3002\u5B89\u88C5\u540E\u5982\u6709\u63D0\u793A\uFF0C\u8BF7\u91CD\u65B0\u6253\u5F00 DSH\u3002",
  updateInstalling: "\u6B63\u5728\u6821\u9A8C\u5E76\u5B89\u88C5\u5DF2\u786E\u8BA4\u7684\u66F4\u65B0\u2026",
  updateRestart: "\u65B0\u7248\u672C\u5DF2\u5B89\u88C5\uFF0C\u8BF7\u5B8C\u6574\u9000\u51FA DSH \u5E76\u91CD\u65B0\u6253\u5F00\uFF0C\u5B8C\u6210\u65B0\u7248\u52A0\u8F7D\u3002",
  updateDone: "\u65B0\u7248\u672C\u5DF2\u5B89\u88C5\u5E76\u751F\u6548\u3002",
  updateFailed: "\u4E0A\u6B21\u5B89\u88C5 {version} \u5931\u8D25\u3002",
  updateInterrupted: "\u4E0A\u6B21\u5B89\u88C5 {version} \u65F6\u4E2D\u65AD\u3002",
  updateUnknownOutcome: "\u8BF7\u6838\u5BF9\u5B89\u88C5\u72B6\u6001\u540E\u7EE7\u7EED\uFF1B\u7ED3\u679C\u4ECD\u5F85\u786E\u8BA4\u65F6\uFF0C\u5B8C\u6574\u9000\u51FA\u5E76\u91CD\u65B0\u6253\u5F00 DSH\u3002",
  updateReconcile: "\u6838\u5BF9\u5B89\u88C5\u72B6\u6001",
  updateRetry: "\u91CD\u65B0\u6838\u5BF9\u6B64\u6B21\u8BF7\u6C42",
  updateUnavailable: "\u5F53\u524D profile \u7684\u539F\u751F\u66F4\u65B0\u7BA1\u7406\u5668\u4E0D\u53EF\u7528\u3002",
  updateBusy: "\u8BF7\u5148\u5B8C\u6210\u5F53\u524D\u64CD\u4F5C\uFF0C\u518D\u5347\u7EA7\u63D2\u4EF6\u3002",
  updateErrorNetwork: "\u65E0\u6CD5\u4ECE GitHub \u83B7\u53D6\u53D1\u884C\u4FE1\u606F\u3002",
  updateErrorTimeout: "\u8BF7\u6C42 GitHub \u8D85\u65F6\u3002",
  updateManualRetryAt: "{time} \u8D77\u53EF\u4EE5\u91CD\u65B0\u68C0\u67E5 GitHub\u3002",
  updateNpmVersions: "\u5728 npm \u67E5\u770B {name}",
  updateNpmVersion: "npm \u7248\u672C\u53F7",
  updateNpmGuide: "\u9009\u4E00\u4E2A\u652F\u6301 DSH {host} \u7684\u5DF2\u53D1\u5E03\u7248\u672C\u3002\u5728\u300C\u63D2\u4EF6 \u2192 \u6DFB\u52A0\u63D2\u4EF6\u300D\u7C98\u8D34\u4E0B\u8F7D\u94FE\u63A5\uFF0C\u6216\u8F93\u5165\u5DF2\u4E0B\u8F7D\u6587\u4EF6\u7684\u5B8C\u6574\u8DEF\u5F84\u3002",
  updateNpmDownload: "\u4ECE npm \u4E0B\u8F7D v{version}",
  updateNpmInvalid: "\u8BF7\u8F93\u5165\u9AD8\u4E8E {version} \u7684\u7A33\u5B9A\u7248\u672C\u53F7\uFF0C\u683C\u5F0F\u4E3A\u4E09\u6BB5\u6570\u5B57\uFF0C\u4EE5\u70B9\u5206\u9694\u3002",
  updateErrorService: "\u65E0\u6CD5\u8FDE\u63A5\u63D2\u4EF6\u670D\u52A1\uFF0C\u8BF7\u786E\u8BA4\u63D2\u4EF6\u5DF2\u52A0\u8F7D\u540E\u518D\u8BD5\u3002",
  updateErrorRate: "GitHub \u9650\u5236\u4E86\u66F4\u65B0\u8BF7\u6C42\uFF0C\u8BF7\u7A0D\u540E\u91CD\u65B0\u68C0\u67E5\u3002",
  updateErrorChanged: "\u53D1\u884C\u5185\u5BB9\u5DF2\u53D8\u5316\uFF0C\u8BF7\u91CD\u65B0\u68C0\u67E5\u5E76\u6838\u5BF9\u65B0\u7248\u8BF4\u660E\u3002",
  updateErrorIntegrity: "\u5B89\u88C5\u5305\u6821\u9A8C\u5931\u8D25\uFF0C\u8BF7\u91CD\u65B0\u68C0\u67E5\u66F4\u65B0\u3002",
  updateErrorState: "\u66F4\u65B0\u8BB0\u5F55\u6216\u7F13\u5B58\u5B89\u88C5\u5305\u9700\u8981\u5904\u7406\uFF0C\u8BF7\u67E5\u770B\u5BBF\u4E3B\u8BCA\u65AD\u540E\u518D\u8BD5\u3002",
  updateErrorHost: "\u539F\u751F\u7BA1\u7406\u5668\u672A\u5B8C\u6210\u6B64\u6B21\u5347\u7EA7\uFF0C\u8BF7\u6838\u5BF9\u5BBF\u4E3B\u8BCA\u65AD\u4E0E\u5DF2\u5B89\u88C5\u7248\u672C\u3002",
  updateErrorGeneric: "\u66F4\u65B0\u672A\u80FD\u5B8C\u6210\uFF0C\u8BF7\u91CD\u65B0\u68C0\u67E5\u6216\u67E5\u770B\u5BBF\u4E3B\u8BCA\u65AD\u3002",
  updateDetails: "\u8BCA\u65AD\u4EE3\u7801",
  updateAttemptDetails: "\u4E0A\u6B21\u5347\u7EA7\u8BCA\u65AD\u4EE3\u7801",
  updateNoNotes: "\u6B64\u7248\u672C\u672A\u63D0\u4F9B\u66F4\u65B0\u8BF4\u660E\u3002",
  updateWaiting: "\u63D2\u4EF6\u5347\u7EA7\u671F\u95F4\u6682\u505C\u5F52\u6863\u53D8\u66F4\u3002",
  updateCheckCompact: "\u68C0\u67E5\u66F4\u65B0",
  updateCheckingCompact: "\u68C0\u67E5\u4E2D\u2026",
  updateCurrentCompact: "\u5DF2\u662F\u6700\u65B0",
  updateUnknownCompact: "\u5C1A\u672A\u68C0\u67E5",
  updateIncompatibleCompact: "\u6682\u65E0\u517C\u5BB9\u66F4\u65B0",
  updateInstallingCompact: "\u5B89\u88C5\u4E2D\u2026",
  updateRestartCompact: "\u9700\u8981\u91CD\u542F",
  updateUncertainCompact: "\u7ED3\u679C\u5F85\u6838\u5BF9",
  updateDoneCompact: "\u5DF2\u5B89\u88C5",
  updateErrorCompact: "\u68C0\u67E5\u5931\u8D25",
  updateMore: "\u8BE6\u60C5"
};
function runtimeFailure(code) {
  return ["desktop-primary-runtime-missing", "desktop-primary-runtime-link-broken", "desktop-pnpm-missing", "desktop-pnpm-unreadable"].includes(code);
}
function reason(code, t) {
  if (code === "desktop-primary-runtime-link-broken") return t("updateRuntimeLink");
  if (runtimeFailure(code)) return t("updateRuntimeMissing");
  if (code === "update-source-reload") return t("updateSourceReload");
  if (code === "update-managed") return t("updateManaged");
  if (code === "update-in-progress") return t("updateBusy");
  if (code === "update-restart-required") return t("updateRestart");
  if (code === "update-service-unavailable") return t("updateErrorService");
  if (code === "update-timeout") return t("updateErrorTimeout");
  if (/rate/.test(code)) return t("updateErrorRate");
  if (/network|timeout|unreachable/.test(code)) return t("updateErrorNetwork");
  if (/changed|stale/.test(code)) return t("updateErrorChanged");
  if (/integrity|checksum|package-invalid|metadata|unsafe-archive|response-too-large|redirect-rejected/.test(code)) return t("updateErrorIntegrity");
  if (/state|cache|path/.test(code)) return t("updateErrorState");
  if (/unavailable/.test(code)) return t("updateUnavailable");
  if (/host|manager|install|activation|build/.test(code)) return t("updateErrorHost");
  if (code === "update-outcome-unknown") return t("updateUnknownOutcome");
  return t("updateErrorGeneric");
}
function npmUpdateTarball(version, current) {
  if (!stableVersionParts(version) || !isNewerVersion(version, current)) return;
  return `https://registry.npmjs.org/${PACKAGE_NAME}/-/dsh-archive-delete-${version}.tgz`;
}
function NpmRecovery({ data, t }) {
  const [version, setVersion] = (0, import_react.useState)("");
  const inputId = (0, import_react.useId)();
  const tarball = npmUpdateTarball(version, data.currentVersion);
  const now = Date.now();
  const retryAt = data.code === "update-rate-limited" ? data.nextCheckAt : data.checkedAt !== void 0 && data.checkedAt <= now ? data.checkedAt + MANUAL_CHECK_INTERVAL_MS : void 0;
  const [expired, setExpired] = (0, import_react.useState)();
  (0, import_react.useEffect)(() => {
    if (retryAt === void 0 || retryAt <= Date.now()) return;
    const timer = setTimeout(() => setExpired(retryAt), retryAt - Date.now());
    return () => clearTimeout(timer);
  }, [retryAt]);
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dad-update-npm", children: [
    retryAt !== void 0 && retryAt > now && expired !== retryAt && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: t("updateManualRetryAt", { time: formatTimestamp(retryAt, t) }) }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("a", { href: `https://www.npmjs.com/package/${PACKAGE_NAME}`, target: "_blank", rel: "noreferrer", children: t("updateNpmVersions", { name: PACKAGE_NAME }) }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: t("updateNpmGuide", { host: data.hostVersion }) }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", { htmlFor: inputId, children: t("updateNpmVersion") }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
      "input",
      {
        id: inputId,
        type: "text",
        value: version,
        maxLength: 64,
        spellCheck: false,
        autoComplete: "off",
        "aria-invalid": Boolean(version && !tarball),
        "aria-describedby": version && !tarball ? `${inputId}-hint` : void 0,
        onChange: (event) => setVersion(event.currentTarget.value)
      }
    ),
    version && !tarball && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { id: `${inputId}-hint`, children: t("updateNpmInvalid", { version: data.currentVersion }) }),
    tarball && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("a", { href: tarball, target: "_blank", rel: "noreferrer", children: t("updateNpmDownload", { version }) })
  ] });
}
function UpdateCard({ controller, Button, t, archiveBusy = false }) {
  const state = (0, import_react.useSyncExternalStore)(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  const container = (0, import_react.useRef)(null);
  const reviewTitle = (0, import_react.useId)();
  const previousReview = (0, import_react.useRef)(null);
  (0, import_react.useEffect)(() => {
    if (state.reviewId) container.current?.querySelector("[data-update-cancel]")?.focus();
    else if (previousReview.current) container.current?.querySelector("[data-update-review]")?.focus();
    previousReview.current = state.reviewId;
  }, [state.reviewId]);
  if (!controller.available) return null;
  const data = state.data;
  const installation = data?.installation;
  const restart = Boolean(data && data.currentVersion !== data.installedVersion) || installation?.status === "restart-required";
  const installing = state.installing || installation?.status === "installing";
  const uncertain = state.uncertain || installation?.status === "unknown";
  const busy = archiveBusy || state.checking || state.installing || state.uncertain;
  const canReview = data?.availability === "available" && data.canInstall && !state.error && !restart && !uncertain && !installing;
  const terminalAttempt = installation?.status === "failed" || installation?.status === "interrupted" ? installation : void 0;
  const lastAttempt = !installing && !restart && !uncertain ? terminalAttempt : void 0;
  const code = state.error ?? (data?.availability === "error" ? data.code : terminalAttempt ? void 0 : installation?.code);
  const installError = Boolean(code && uncertain);
  if (!data && !state.error) return null;
  if (!installing && !uncertain && data?.managedBy && !state.error) {
    return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", { className: "dad-update", "aria-label": t("updateTitle"), children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dad-update-version", children: `v${data.currentVersion}` }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { role: "status", className: restart ? "dad-update-attention" : "dad-update-status", children: restart ? t("updateRestart") : t(data.managedBy === "registry" ? "updateRegistry" : "updateGit") })
    ] });
  }
  if (code === "update-source-reload" && !restart && !installing && !uncertain)
    return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "dad-update", role: "status", children: t("updateSourceReload") });
  if (code && runtimeFailure(code) && !restart && !installing && !uncertain) {
    return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", { className: "dad-update", "aria-label": t("updateTitle"), "aria-busy": state.checking, children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dad-update-summary", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { role: "status", className: "dad-update-attention", children: t("updateRuntime") }) }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "dad-update-controls", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, { size: "sm", variant: "outline", disabled: state.checking, onClick: () => {
        void controller.check(true);
      }, children: t(state.checking ? "updateCheckingCompact" : "updateRuntimeCheck") }) }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("details", { className: "dad-update-info", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("summary", { children: t("updateMore") }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dad-update-info-content", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: reason(code, t) }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", { children: code })
        ] })
      ] })
    ] });
  }
  const showNpmRecovery = data?.availability === "error" && data.canInstall && !state.error && !busy && !restart && !uncertain && !installing && (code === "update-timeout" || code === "update-network" || code === "update-rate-limited");
  const status = installing ? t("updateInstalling") : restart ? t("updateRestart") : uncertain ? t("updateUnknownOutcome") : code ? reason(code, t) : data?.availability === "available" ? t("updateAvailable", { version: data.candidate.version }) : data?.availability === "current" ? t("updateCurrentStatus") : data?.availability === "incompatible" ? t("updateIncompatible") : installation?.status === "installed" ? t("updateDone") : t("updateUnknownStatus");
  const compactStatus = state.checking ? t("updateCheckingCompact") : installing ? t("updateInstallingCompact") : restart ? t("updateRestartCompact") : uncertain ? t("updateUncertainCompact") : code ? t("updateErrorCompact") : data?.availability === "available" ? t("updateAvailable", { version: data.candidate.version }) : data?.availability === "current" ? t("updateCurrentCompact") : data?.availability === "incompatible" ? t("updateIncompatibleCompact") : installation?.status === "installed" ? t("updateDoneCompact") : t("updateUnknownCompact");
  const releaseLink = data?.candidate && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("a", { href: data.candidate.releaseUrl, target: "_blank", rel: "noreferrer", children: t(data.availability === "error" ? "updatePreviousRelease" : "updateRelease") });
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", { ref: container, className: "dad-update", "aria-label": t("updateTitle"), "aria-busy": state.installing || state.checking, children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dad-update-summary", children: [
      data ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dad-update-versions", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { className: "dad-update-version", "aria-label": t("updateCurrent", { version: data.currentVersion }), children: [
          "v",
          data.currentVersion
        ] }),
        data.currentVersion !== data.installedVersion && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { "aria-hidden": "true", children: "\u2192" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { className: "dad-update-version", "aria-label": t("updateInstalled", { version: data.installedVersion }), children: [
            "v",
            data.installedVersion
          ] })
        ] })
      ] }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "dad-update-label", children: t("updateTitle") }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { role: "status", title: status, className: `dad-update-status${restart || uncertain ? " dad-update-attention" : ""}`, children: compactStatus })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dad-update-controls", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, { size: "sm", variant: "outline", "aria-label": t(state.uncertain ? "updateReconcile" : "updateCheck"), title: t(state.uncertain ? "updateReconcile" : "updateCheck"), disabled: state.installing || state.checking, onClick: () => {
        void controller.check(true);
      }, children: t(state.checking ? "updateCheckingCompact" : state.uncertain ? "updateReconcile" : "updateCheckCompact") }),
      canReview && !state.reviewId && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, { size: "sm", variant: "outline", disabled: busy, "data-update-review": "", onClick: controller.review, children: t("updateReview") }),
      state.uncertain && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, { size: "sm", variant: "outline", disabled: state.installing || state.checking, onClick: () => {
        void controller.retry();
      }, children: t("updateRetry") })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("details", { className: "dad-update-info", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("summary", { children: t("updateMore") }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dad-update-info-content", children: [
        data && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [
          t("updateCurrent", { version: data.currentVersion }),
          data.currentVersion !== data.installedVersion && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
            " \xB7 ",
            t("updateInstalled", { version: data.installedVersion })
          ] })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: status }),
        !state.reviewId && releaseLink,
        showNpmRecovery && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(NpmRecovery, { data, t }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [
          t("updateAutomatic"),
          data?.checkedAt !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
            " ",
            t("updateChecked", { time: formatTimestamp(data.checkedAt, t) })
          ] })
        ] }),
        code && !installError && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
            t("updateDetails"),
            ": "
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", { children: code })
        ] }),
        lastAttempt?.code && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
            t("updateAttemptDetails"),
            ": "
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", { children: lastAttempt.code })
        ] })
      ] })
    ] }),
    lastAttempt && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "dad-update-attempt", children: t(lastAttempt.status === "interrupted" ? "updateInterrupted" : "updateFailed", { version: lastAttempt.version }) }),
    installError && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dad-update-error", role: "alert", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: reason(code, t) }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("details", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("summary", { children: t("updateDetails") }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", { children: code })
      ] })
    ] }),
    state.reviewId && data?.candidate && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dad-update-review", role: "group", "aria-labelledby": reviewTitle, children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dad-update-review-heading", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { id: reviewTitle, children: t("updateConfirmTitle", { version: data.candidate.version }) }),
        releaseLink
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("details", { open: true, children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("summary", { children: t("updateNotes") }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("pre", { children: data.candidate.notes || t("updateNoNotes") })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "dad-update-scope", children: t("updateScope") }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dad-update-actions", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, { size: "sm", variant: "outline", disabled: state.installing, "data-update-cancel": "", onClick: controller.cancelReview, children: t("updateCancel") }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, { size: "sm", variant: "primary", disabled: busy || !canReview, onClick: () => {
          void controller.confirm();
        }, children: t("updateConfirm") })
      ] })
    ] })
  ] });
}
var UPDATE_CSS = `
.dad-config>button{align-self:flex-start;max-width:100%;white-space:normal}
.dad-update{
  --dad-update-fg:var(--dsw-alias-label-primary,CanvasText);
  --dad-update-muted:var(--dsw-alias-label-secondary,GrayText);
  --dad-update-border:var(--dsw-alias-border-l1,#8883);
  --dad-update-surface:var(--dsw-alias-bg-layer-1,#8881);
  display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px;
  padding:4px 0;min-width:0;font-size:12px;line-height:1.5;color:var(--dad-update-muted);
}
.dad-update p{margin:0}
.dad-update-summary,.dad-update-versions,.dad-update-controls,.dad-update-actions{
  display:flex;align-items:center;flex-wrap:wrap;gap:6px;min-width:0;
}
.dad-update-summary{flex:1 1 150px;column-gap:10px}
.dad-update-versions{font-variant-numeric:tabular-nums}
.dad-update-version{
  padding:1px 6px;border:1px solid var(--dad-update-border);border-radius:6px;
  background:var(--dad-update-surface);color:var(--dad-update-fg);font-weight:500;
}
.dad-update-label{color:var(--dad-update-fg);font-weight:500}
.dad-update-status{overflow-wrap:anywhere}
.dad-update-attention,.dad-update-attempt{color:var(--dsw-alias-status-warning,#a57420)}
.dad-update-attempt{flex-basis:100%;overflow-wrap:anywhere}
.dad-update-controls button,.dad-update-actions button{min-height:28px;font-size:12px;white-space:normal}
.dad-update-actions{justify-content:flex-end}
.dad-update a{color:var(--dsw-alias-button-primary-bg,#2878e0);text-underline-offset:3px}
.dad-update a:focus-visible,.dad-update summary:focus-visible{outline:2px solid currentColor;outline-offset:2px}
.dad-update details{min-width:0}
.dad-update summary{cursor:pointer}
.dad-update-info[open]{flex-basis:100%}
.dad-update-info>summary{
  display:inline-flex;align-items:center;gap:7px;min-height:28px;padding:0 6px;
  border-radius:6px;list-style:none;
}
.dad-update-info>summary::-webkit-details-marker{display:none}
.dad-update-info>summary::before{
  content:'';width:5px;height:5px;border:solid currentColor;border-width:1px 1px 0 0;
  transform:rotate(45deg);
}
.dad-update-info[open]>summary::before{transform:rotate(135deg)}
.dad-update-info>summary:hover{background:var(--dad-update-surface);color:var(--dad-update-fg)}
.dad-update-info-content,.dad-update-review,.dad-update-error{
  padding:10px 12px;border:1px solid var(--dad-update-border);border-radius:8px;
  background:var(--dad-update-surface);overflow-wrap:anywhere;
}
.dad-update-info-content,.dad-update-review{
  display:flex;flex-direction:column;gap:8px;min-width:0;
}
.dad-update-info-content{align-items:flex-start;margin-top:4px}
.dad-update-npm{display:grid;justify-items:start;gap:6px;max-width:100%}
.dad-update-npm input{max-width:100%;width:14ch;box-sizing:border-box;font:inherit;color:var(--dad-update-fg);background:var(--dad-update-surface);border:1px solid var(--dad-update-border);border-radius:4px;padding:3px 6px}
.dad-update-review,.dad-update-error{flex-basis:100%;min-width:0;color:var(--dad-update-fg)}
.dad-update-review-heading{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:4px 12px}
.dad-update-review-heading strong{font-size:13px;font-weight:600}
.dad-update-review pre{
  max-height:180px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;
  border-inline-start:2px solid var(--dad-update-border);padding-inline-start:9px;
  font:inherit;margin:6px 0;
}
.dad-update-scope{color:var(--dad-update-muted)}
`;

// src/host-diagnostics.ts
var IDLE_RELEASE_REFUSALS = {
  "lifecycle-symbols": "The Cordis lifecycle effect symbol could not be resolved.",
  "agent-registry": "The host agent registry is unavailable or incompatible.",
  "agent-loop": "The host agent loop service is unavailable.",
  "session-flush": "The session flush capability is unavailable.",
  "factory-unavailable": "The agent registry could not resolve its owning factory.",
  "factory-identity": "The agent loop and factory do not share a verifiable runtime.",
  "lifecycle-registry": "The runtime context has no iterable lifecycle registry.",
  "runtime-fibers": "A runtime does not expose an iterable fiber collection.",
  "runtime-enumeration": "The runtime fiber collection could not be inspected.",
  "agent-inventory": "The agent registry returned an unrecognized live-agent list.",
  "agent-state": "A loaded session has no verifiable agent phase or inbox.",
  "lifecycle-disposables": "A runtime fiber does not expose iterable owner effects.",
  "lifecycle-owner-missing": "No unique lifecycle owner effect matches a loaded session."
};
var ZH_REASONS = {
  "lifecycle-symbols": "\u65E0\u6CD5\u89E3\u6790 Cordis \u751F\u547D\u5468\u671F\u6807\u8BB0\u3002",
  "agent-registry": "\u5BBF\u4E3B\u4EE3\u7406\u6CE8\u518C\u8868\u4E0D\u53EF\u7528\u6216\u7ED3\u6784\u4E0D\u517C\u5BB9\u3002",
  "agent-loop": "\u5BBF\u4E3B\u4EE3\u7406\u5FAA\u73AF\u670D\u52A1\u4E0D\u53EF\u7528\u3002",
  "session-flush": "\u5BBF\u4E3B\u7F3A\u5C11\u4F1A\u8BDD\u5199\u5165\u5B8C\u6210\u63A5\u53E3\u3002",
  "factory-unavailable": "\u4EE3\u7406\u6CE8\u518C\u8868\u65E0\u6CD5\u89E3\u6790\u6240\u5C5E\u5DE5\u5382\u3002",
  "factory-identity": "\u4EE3\u7406\u5FAA\u73AF\u4E0E\u5DE5\u5382\u7684\u8FD0\u884C\u65F6\u8EAB\u4EFD\u4E0D\u4E00\u81F4\u3002",
  "lifecycle-registry": "\u8FD0\u884C\u65F6\u7F3A\u5C11\u53EF\u679A\u4E3E\u7684\u751F\u547D\u5468\u671F\u6CE8\u518C\u8868\u3002",
  "runtime-fibers": "\u8FD0\u884C\u65F6\u7F3A\u5C11\u53EF\u679A\u4E3E\u7684 fiber \u96C6\u5408\u3002",
  "runtime-enumeration": "\u65E0\u6CD5\u68C0\u67E5\u8FD0\u884C\u65F6\u7684 fiber \u96C6\u5408\u3002",
  "agent-inventory": "\u4EE3\u7406\u6CE8\u518C\u8868\u8FD4\u56DE\u7684\u5217\u8868\u683C\u5F0F\u65E0\u6CD5\u8BC6\u522B\u3002",
  "agent-state": "\u5DF2\u52A0\u8F7D\u4F1A\u8BDD\u7F3A\u5C11\u53EF\u9A8C\u8BC1\u7684\u4EE3\u7406\u9636\u6BB5\u6216\u6536\u4EF6\u7BB1\u3002",
  "lifecycle-disposables": "\u8FD0\u884C\u65F6 fiber \u7F3A\u5C11\u53EF\u679A\u4E3E\u7684\u751F\u547D\u5468\u671F\u6E05\u7406\u51FD\u6570\u3002",
  "lifecycle-owner-missing": "\u65E0\u6CD5\u4E3A\u5DF2\u52A0\u8F7D\u4F1A\u8BDD\u627E\u5230\u552F\u4E00\u7684\u751F\u547D\u5468\u671F\u6240\u6709\u8005\u3002"
};
function idleReleaseReasons(language) {
  return language === "zh" ? ZH_REASONS : IDLE_RELEASE_REFUSALS;
}
var CHECK_LABELS = {
  en: {
    "lifecycle-symbols": "Lifecycle effect symbol",
    "agent-registry": "Agent registry",
    "agent-loop": "Agent loop service",
    "session-flush": "Session flush interface",
    "factory-unavailable": "Owning factory resolution",
    "factory-identity": "Factory and runtime identity",
    "lifecycle-registry": "Lifecycle registry",
    "runtime-fibers": "Runtime fiber collections",
    "runtime-enumeration": "Runtime fiber enumeration",
    "agent-inventory": "Live-agent inventory",
    "agent-state": "Loaded-session agent state",
    "lifecycle-disposables": "Lifecycle owner effects",
    "lifecycle-owner-missing": "Unique loaded-session owner"
  },
  zh: {
    "lifecycle-symbols": "\u751F\u547D\u5468\u671F\u6807\u8BB0",
    "agent-registry": "\u4EE3\u7406\u6CE8\u518C\u8868",
    "agent-loop": "\u4EE3\u7406\u5FAA\u73AF\u670D\u52A1",
    "session-flush": "\u4F1A\u8BDD\u5199\u5165\u5B8C\u6210\u63A5\u53E3",
    "factory-unavailable": "\u6240\u5C5E\u5DE5\u5382\u89E3\u6790",
    "factory-identity": "\u5DE5\u5382\u4E0E\u8FD0\u884C\u65F6\u8EAB\u4EFD",
    "lifecycle-registry": "\u751F\u547D\u5468\u671F\u6CE8\u518C\u8868",
    "runtime-fibers": "\u8FD0\u884C\u65F6 fiber \u96C6\u5408",
    "runtime-enumeration": "\u8FD0\u884C\u65F6 fiber \u679A\u4E3E",
    "agent-inventory": "\u5DF2\u52A0\u8F7D\u4EE3\u7406\u5217\u8868",
    "agent-state": "\u5DF2\u52A0\u8F7D\u4F1A\u8BDD\u7684\u4EE3\u7406\u72B6\u6001",
    "lifecycle-disposables": "\u751F\u547D\u5468\u671F\u6E05\u7406\u51FD\u6570",
    "lifecycle-owner-missing": "\u5DF2\u52A0\u8F7D\u4F1A\u8BDD\u7684\u552F\u4E00\u6240\u6709\u8005"
  }
};
function idleReleaseChecks(language) {
  return CHECK_LABELS[language];
}

// src/client-ui.tsx
var import_jsx_runtime2 = require("react/jsx-runtime");
var CLIENT_NAMESPACE = "qwqbig.archiveDelete";
var en = {
  ...updateEn,
  dateLocale: "en-US",
  title: "Archives, trash & storage",
  manage: "Manage archives, trash and storage",
  menuTrash: "Move to trash",
  archived: "Archived",
  trash: "Trash",
  storage: "Storage overview",
  close: "Close",
  refresh: "Refresh",
  cancel: "Cancel",
  back: "Back",
  loading: "Loading\u2026",
  working: "Processing the selected records\u2026",
  scope: "Session logs and their dedicated subagent logs are included. Shared attachments, spill files, project files and other plugins\u2019 caches are retained.",
  noArchives: "No archived conversations",
  noTrash: "Your trash is empty",
  emptyArchivesHint: "Conversations you archive in DSH will appear here.",
  emptyTrashHint: "Moved conversations stay here until you restore or delete them.",
  selectAll: "Select all ({n})",
  selectPage: "Select this page ({n})",
  clearSelection: "Clear selection",
  selected: "{n} selected",
  estimatedSize: "About {size}",
  moveSelected: "Move selected to trash",
  restoreSelected: "Restore selected",
  purgeSelected: "Delete permanently",
  moveTitle: "Move these conversations to trash?",
  restoreTitle: "Restore these conversations?",
  purgeTitle: "Permanently delete these conversations?",
  moveDescription: "Review the selected conversations and subagents before moving.",
  restoreDescription: "Restore to the original workspace as archived. Removed workspaces become Ungrouped.",
  purgeDescription: "Delete the selected logs and recovery records permanently. This cannot be undone.",
  confirmTrash: "Confirm move to trash",
  confirmRestore: "Confirm restore",
  confirmPurge: "Confirm permanent deletion",
  previewExpired: "This preview expired. Go back and review your selection again.",
  previewEmpty: "No eligible records remain. Go back and refresh the list.",
  archivedHint: "Running work and uncertain relationships stay protected.",
  trashHint: "Restored conversations remain archived.",
  retention: "Trash is kept until you restore or delete it.",
  scopeTitle: "What this includes",
  helpAndDiagnostics: "Help and diagnostics",
  pages: "Conversation pages",
  previousPage: "Previous",
  nextPage: "Next",
  pageNumber: "Page {page} of {pages}",
  pending: "Pending restart",
  pendingHint: "Still in the original location. Review again to try moving now.",
  cancelPending: "Cancel pending move",
  reviewPending: "Cancel waiting and review",
  pendingCancelled: "Pending move cancelled",
  childCount: "Subagents: {n}",
  memberCount: "Conversations: {n}",
  ready: "Ready",
  blocked: "Protected",
  pendingPreview: "Try idle release",
  previewCount: "Selected",
  previewMembers: "Conversations in scope",
  previewSize: "Size in scope",
  previewReady: "Ready: {n}",
  previewPending: "Try idle release: {n}",
  previewBlocked: "Will skip: {n}",
  previewPendingHint: "DSH will try to release this conversation when you confirm. If it stays open, the move will be queued.",
  expires: "Confirmation is valid until {time}.",
  result: "Latest result",
  resultDetails: "View details",
  resultSummary: "{succeeded} succeeded \xB7 {pending} pending \xB7 {skipped} skipped \xB7 {failed} failed",
  retry: "Review and retry",
  retryRequest: "Retry the same request",
  unknown: "The request outcome is unconfirmed. Refresh its status or retry this request.",
  error: "The operation could not be completed.",
  unsupported: "Data operations are unavailable on this host.",
  supportDetails: "Host: {version} \xB7 {platform}",
  errorDetails: "Details",
  ungrouped: "Ungrouped",
  idleAvailable: "Local host: idle release available",
  idleUnavailable: "Local host: idle release unavailable",
  idleUnverified: "Local host: idle release not yet verified",
  idleObservation: "Live interface check. Each selected conversation is checked again before processing.",
  probePass: "Passed",
  probeFail: "Unavailable",
  probeUntested: "Not tested",
  purgeHistory: "Recent permanent deletions ({n})",
  purgeHistoryHint: "Up to 200 records from the last 30 days: conversation ID, confirmed completion time and log size.",
  "status.moved": "Moved to trash",
  "status.pending": "Pending restart",
  "status.restored": "Restored",
  "status.purged": "Permanently deleted",
  "status.cancelled": "Cancelled",
  "status.skipped": "Skipped",
  "status.failed": "Failed",
  checking: "Checking the selected records\u2026",
  operationContinues: "Started operations continue after closing this window.",
  listFailure: "Unable to read the current records. Refresh to try again.",
  reasonActive: "This conversation or a related task is active. Finish it before continuing.",
  reasonBusy: "Another process holds the session write lock. Close that instance and review again.",
  reasonLoaded: "DSH still holds this idle conversation. It remains pending; cancel waiting and review to try again, or let the next startup recheck it.",
  reasonLifecycle: "DSH could not confirm this conversation\u2019s ownership. Refresh and review again.",
  reasonRelease: "DSH could not release this idle conversation. Try again later.",
  reasonChanged: "The archive state or session content changed. Review a new preview.",
  reasonRecovery: "An interrupted operation needs recovery before another change is allowed.",
  reasonCancelReview: "Confirm cancellation again to resolve an older interrupted request. This queued move stays paused until then.",
  reasonInterrupted: "This operation was interrupted. Review its current state before retrying.",
  reasonPending: "This conversation is already pending. Cancel waiting and review for a fresh confirmation.",
  reasonArchived: "Only archived conversations can be moved to trash.",
  reasonMissing: "The selected record no longer exists. Refresh the list.",
  reasonSide: "This session has a side conversation that only opens from its source. Both will stay in DSH.",
  reasonLineage: "A related conversation has uncertain ownership. This group is protected.",
  reasonPath: "The storage location could not be verified. Refresh and review again.",
  reasonConflict: "The restore destination already contains files. Check that location before retrying.",
  reasonOverlap: "These selections share a related conversation. Select each group once.",
  reasonPlatform: "This release supports macOS and Windows Desktop.",
  reasonVersion: "To keep your current DSH version, choose a compatible plugin release. This release supports DSH Desktop {required}.",
  reasonBackend: "The official JSONL storage backend is required.",
  reasonCapabilities: "Required DSH services are unavailable or incompatible.",
  reasonInitialization: "Archive storage could not be initialized. Check the host diagnostics and reload the plugin.",
  reasonStoreBusy: "Another DSH process owns this trash store. Close that instance before continuing.",
  reasonTransport: "DSH could not return a valid response. Check the connection and refresh to review the current state.",
  reasonOperation: "The operation could not complete. Review its current state before retrying.",
  reasonDamaged: "This record is incomplete or invalid. See details for the cause.",
  dataIssues: "{n} records or storage areas need attention",
  dataIssuesHint: "These records are unavailable for selection. Expand details to see why.",
  storagePrevious: "Showing the previous scan.",
  sort: "Sort",
  sortDefault: "Default order",
  sortSize: "Largest first",
  storageHost: "DSH storage",
  storageHostScan: "Scan DSH storage",
  storageWorkspace: "Workspace",
  storageWorkspaceChoose: "Choose a workspace\u2026",
  storageWorkspaceScan: "Scan selected workspace",
  storageScan: "Scan",
  storageMainDirectory: "{name} (main directory)",
  storageWorkspaceHint: "Choose a workspace, then scan.",
  storageReadOnly: "Read-only",
  storageScanning: "Reading file metadata\u2026",
  storageCancel: "Cancel scan",
  storageRefreshWorkspaces: "Refresh workspace list",
  storageReasonBusy: "The previous scan is still finishing. Wait a moment, then scan again.",
  storageReasonClosed: "The plugin is stopping. Reload it before scanning again.",
  storageReasonWorkspaceChanged: "The workspace changed during the scan. Refresh the workspace list, select it again and rescan.",
  storageReasonWorkspaceMissing: "This workspace is no longer registered. Refresh the workspace list and choose another.",
  storageReasonUnsafeWorkspace: "Choose a project folder outside protected DSH storage. Home folders, drive roots and redirected paths cannot be scanned as workspaces.",
  storageCancelled: "Scan cancelled.",
  storageFailed: "Storage could not be read. Try a new scan.",
  storageUnavailable: "Storage overview is unavailable on this host.",
  storageEmpty: "Start a scan to see storage usage",
  storageEmptyHint: "Scan DSH or choose a workspace above.",
  storageMeasured: "Measured files",
  storageMetric: "Logical file sizes; duplicate paths and hard links are counted once.",
  storageComplete: "Complete",
  storagePartial: "Partial",
  storagePartialHint: "Partial result. See scan details for skipped entries.",
  storageObserved: "Observed {time} \xB7 {duration} ms",
  storageWindow: "Scan started {time}",
  storageFiles: "{unique} unique files \xB7 {paths} file paths",
  storageDirectoryFiles: "File paths: {n}",
  storageUnknown: "Unknown",
  storageMissing: "Not found",
  storageCategoryUnavailable: "Unavailable",
  storageCategoryComplete: "Complete",
  storageCategoryPartial: "Partial",
  storageBreakdown: "Storage categories",
  storageOverlap: "Some categories overlap. Their sizes cannot be added together; the total above removes verified duplicates.",
  storageIdentity: "File identity was unavailable for {n} paths; duplicate detection may be incomplete.",
  storageDeduplicated: "Counted once: {links} duplicate hard links and {paths} repeated paths.",
  storageTypeBreakdown: "File types",
  storageFileCount: "Files: {n}",
  storageUpdated: "Updated {time}",
  storageOtherLocations: "Other locations ({n})",
  storageUnavailableCount: "{n} unavailable",
  storageScanDetails: "Statistics details",
  storageKindDependencies: "Dependencies",
  storageKindBuild: "Build folders",
  storageKindVersionControl: "Version control",
  storageKindLogs: "Logs",
  storageKindMedia: "Media",
  storageKindArchives: "Archives",
  storageKindCode: "Code & config",
  storageKindDocuments: "Documents",
  storageKindOther: "Other files",
  storageDetails: "Details",
  storageLargest: "Largest files",
  storageDirectories: "Top-level folders",
  storageRootFiles: "Files at the root",
  storageDirectoryShare: "Share of {size} measured by path",
  storageDirectoryMore: "More entries ({n})",
  storageDirectoryMetric: "Folder sizes count each file path. Hard links can put the same file in more than one folder.",
  storageNoFiles: "No files measured in this category.",
  storageNoDirectories: "No folder totals available.",
  storageSource: "Origin unknown",
  storageProvenance: "Types are identified from folder names and file extensions.",
  storageNotSnapshot: "Files can change while a scan is running. Results describe the observation window, not a fixed snapshot.",
  storageIssues: "Scan notes",
  storageOtherIssue: "Some entries could not be measured ({code}).",
  storageIssueTime: "Time limit reached",
  storageIssueEntries: "Entry limit reached",
  storageIssueDepth: "Folder depth limit reached",
  storageIssueCancelled: "Scan cancelled",
  storageIssueLink: "Symbolic link skipped",
  storageIssueDevice: "Another volume skipped",
  storageIssueSpecial: "Special file skipped",
  storageIssueChanged: "File or folder changed during the scan",
  storageIssueUnreadable: "File or folder could not be read",
  storageIssueRoot: "Storage location is unavailable",
  storageIssueSize: "Size could not be represented exactly",
  storageIssueMemory: "This index is held in memory; there is no disk file to measure.",
  storageSkipped: "Skipped or uncertain entries",
  storageCounterSymlinks: "Symbolic links: {n}",
  storageCounterUnreadable: "Unreadable: {n}",
  storageCounterChanged: "Changed: {n}",
  storageCounterUnsupported: "Unsupported: {n}",
  storageCounterCrossDevice: "Other volumes: {n}",
  storageCounterDepth: "Depth limits: {n}",
  storageCounterHardlinks: "Duplicate hard links: {n}",
  storageCounterPaths: "Duplicate paths: {n}",
  storageCounterExcluded: "Separately categorized paths: {n}",
  storageCategorySessions: "Session logs",
  storageCategoryTrash: "Trash",
  storageCategoryStaging: "Operation staging",
  storageCategoryReceipts: "Operation receipts",
  storageCategoryOperations: "Operation records",
  storageCategoryAttachments: "Attachments",
  storageCategoryCache: "DSH cache",
  storageCategoryAttachmentCache: "Attachment cache",
  storageCategorySpill: "Spill files",
  storageCategorySettings: "DSH settings",
  storageCategoryWorkspace: "Workspace files",
  storageCategoryProfiles: "Plugin profiles",
  storageCategorySearch: "Search index",
  storageCategoryOther: "Other DSH files"
};
var zh = {
  ...updateZh,
  dateLocale: "zh-CN",
  title: "\u5F52\u6863\u3001\u56DE\u6536\u7AD9\u4E0E\u5B58\u50A8",
  manage: "\u7BA1\u7406\u5F52\u6863\u3001\u56DE\u6536\u7AD9\u4E0E\u5B58\u50A8",
  menuTrash: "\u79FB\u5165\u56DE\u6536\u7AD9",
  archived: "\u5DF2\u5F52\u6863",
  trash: "\u56DE\u6536\u7AD9",
  storage: "\u5B58\u50A8\u6982\u89C8",
  close: "\u5173\u95ED",
  refresh: "\u5237\u65B0",
  cancel: "\u53D6\u6D88",
  back: "\u8FD4\u56DE",
  loading: "\u6B63\u5728\u8BFB\u53D6\u2026",
  working: "\u6B63\u5728\u5904\u7406\u9009\u4E2D\u7684\u8BB0\u5F55\u2026",
  scope: "\u5904\u7406\u8303\u56F4\u5305\u542B\u4F1A\u8BDD\u65E5\u5FD7\u53CA\u5176\u4E13\u5C5E\u5B50\u4EE3\u7406\u65E5\u5FD7\u3002\u5171\u4EAB\u9644\u4EF6\u3001spill \u6587\u4EF6\u3001\u9879\u76EE\u6587\u4EF6\u548C\u5176\u4ED6\u63D2\u4EF6\u7F13\u5B58\u4F1A\u4FDD\u7559\u3002",
  noArchives: "\u6682\u65E0\u5DF2\u5F52\u6863\u4F1A\u8BDD",
  noTrash: "\u56DE\u6536\u7AD9\u4E3A\u7A7A",
  emptyArchivesHint: "\u5728 DSH \u4E2D\u5F52\u6863\u7684\u4F1A\u8BDD\u4F1A\u663E\u793A\u5728\u8FD9\u91CC\u3002",
  emptyTrashHint: "\u79FB\u5165\u7684\u4F1A\u8BDD\u4F1A\u4FDD\u7559\uFF0C\u76F4\u5230\u4F60\u9009\u62E9\u6062\u590D\u6216\u6E05\u9664\u3002",
  selectAll: "\u5168\u9009\uFF08{n}\uFF09",
  selectPage: "\u9009\u62E9\u672C\u9875\uFF08{n}\uFF09",
  clearSelection: "\u6E05\u9664\u9009\u62E9",
  selected: "\u5DF2\u9009\u62E9 {n} \u9879",
  estimatedSize: "\u7EA6 {size}",
  moveSelected: "\u5C06\u6240\u9009\u79FB\u5165\u56DE\u6536\u7AD9",
  restoreSelected: "\u6062\u590D\u6240\u9009",
  purgeSelected: "\u6C38\u4E45\u6E05\u9664",
  moveTitle: "\u5C06\u8FD9\u4E9B\u4F1A\u8BDD\u79FB\u5165\u56DE\u6536\u7AD9\uFF1F",
  restoreTitle: "\u6062\u590D\u8FD9\u4E9B\u4F1A\u8BDD\uFF1F",
  purgeTitle: "\u6C38\u4E45\u6E05\u9664\u8FD9\u4E9B\u4F1A\u8BDD\uFF1F",
  moveDescription: "\u6838\u5BF9\u6240\u9009\u4F1A\u8BDD\u53CA\u4E13\u5C5E\u5B50\u4EE3\u7406\u540E\u79FB\u5165\u56DE\u6536\u7AD9\u3002",
  restoreDescription: "\u6062\u590D\u5230\u539F\u5DE5\u4F5C\u533A\u5E76\u4FDD\u6301\u5DF2\u5F52\u6863\uFF1B\u5DE5\u4F5C\u533A\u5DF2\u79FB\u9664\u65F6\u5F52\u5165\u201C\u672A\u5206\u7EC4\u201D\u3002",
  purgeDescription: "\u6C38\u4E45\u6E05\u9664\u6240\u9009\u4F1A\u8BDD\u65E5\u5FD7\u4E0E\u6062\u590D\u8BB0\u5F55\uFF0C\u65E0\u6CD5\u64A4\u9500\u3002",
  confirmTrash: "\u786E\u8BA4\u79FB\u5165\u56DE\u6536\u7AD9",
  confirmRestore: "\u786E\u8BA4\u6062\u590D",
  confirmPurge: "\u786E\u8BA4\u6C38\u4E45\u6E05\u9664",
  previewExpired: "\u9884\u89C8\u5DF2\u8FC7\u671F\uFF0C\u8BF7\u8FD4\u56DE\u5E76\u91CD\u65B0\u6838\u5BF9\u76EE\u6807\u3002",
  previewEmpty: "\u6CA1\u6709\u53EF\u64CD\u4F5C\u8BB0\u5F55\uFF0C\u8BF7\u8FD4\u56DE\u5E76\u5237\u65B0\u5217\u8868\u3002",
  archivedHint: "\u8FD0\u884C\u4E2D\u7684\u5DE5\u4F5C\u4E0E\u5173\u8054\u4E0D\u660E\u7684\u4F1A\u8BDD\u4F1A\u53D7\u5230\u4FDD\u62A4\u3002",
  trashHint: "\u6062\u590D\u540E\u4ECD\u4FDD\u6301\u5DF2\u5F52\u6863\u3002",
  retention: "\u56DE\u6536\u7AD9\u5185\u5BB9\u4F1A\u4FDD\u7559\u5230\u4F60\u6062\u590D\u6216\u6E05\u9664\u4E3A\u6B62\u3002",
  scopeTitle: "\u5904\u7406\u8303\u56F4",
  helpAndDiagnostics: "\u8BF4\u660E\u4E0E\u8BCA\u65AD",
  pages: "\u4F1A\u8BDD\u5206\u9875",
  previousPage: "\u4E0A\u4E00\u9875",
  nextPage: "\u4E0B\u4E00\u9875",
  pageNumber: "\u7B2C {page} / {pages} \u9875",
  pending: "\u5F85\u91CD\u542F\u5904\u7406",
  pendingHint: "\u4ECD\u5728\u539F\u4F4D\u7F6E\u3002\u53EF\u4EE5\u91CD\u65B0\u6838\u5BF9\uFF0C\u5C1D\u8BD5\u7ACB\u5373\u79FB\u5165\u56DE\u6536\u7AD9\u3002",
  cancelPending: "\u53D6\u6D88\u5F85\u5904\u7406",
  reviewPending: "\u53D6\u6D88\u7B49\u5F85\u5E76\u91CD\u65B0\u6838\u5BF9",
  pendingCancelled: "\u5DF2\u53D6\u6D88\u5F85\u5904\u7406",
  childCount: "\u5B50\u4EE3\u7406 {n}",
  memberCount: "\u4F1A\u8BDD {n} \u4E2A",
  ready: "\u53EF\u6267\u884C",
  blocked: "\u5DF2\u4FDD\u62A4",
  pendingPreview: "\u5C1D\u8BD5\u91CA\u653E\u95F2\u7F6E\u5360\u7528",
  previewCount: "\u6240\u9009\u6761\u76EE",
  previewMembers: "\u6D89\u53CA\u4F1A\u8BDD",
  previewSize: "\u6570\u636E\u5927\u5C0F",
  previewReady: "\u53EF\u76F4\u63A5\u5904\u7406 {n} \u9879",
  previewPending: "\u5C1D\u8BD5\u91CA\u653E\u5360\u7528 {n} \u9879",
  previewBlocked: "\u5C06\u8DF3\u8FC7 {n} \u9879",
  previewPendingHint: "\u786E\u8BA4\u540E\uFF0CDSH \u4F1A\u5C1D\u8BD5\u91CA\u653E\u8FD9\u6761\u4F1A\u8BDD\u3002\u5982\u679C\u4ECD\u88AB\u5360\u7528\uFF0C\u5C06\u6392\u961F\u7B49\u5F85\u79FB\u5165\u56DE\u6536\u7AD9\u3002",
  expires: "\u672C\u6B21\u786E\u8BA4\u5728 {time} \u524D\u6709\u6548\u3002",
  result: "\u6700\u8FD1\u7ED3\u679C",
  resultDetails: "\u67E5\u770B\u660E\u7EC6",
  resultSummary: "\u6210\u529F {succeeded} \xB7 \u5F85\u5904\u7406 {pending} \xB7 \u8DF3\u8FC7 {skipped} \xB7 \u5931\u8D25 {failed}",
  retry: "\u91CD\u65B0\u6838\u5BF9\u5E76\u91CD\u8BD5",
  retryRequest: "\u91CD\u8BD5\u540C\u4E00\u6B21\u8BF7\u6C42",
  unknown: "\u8BF7\u6C42\u7ED3\u679C\u5C1A\u672A\u786E\u8BA4\uFF0C\u8BF7\u5237\u65B0\u72B6\u6001\u6216\u91CD\u8BD5\u6B64\u6B21\u8BF7\u6C42\u3002",
  error: "\u64CD\u4F5C\u672A\u80FD\u5B8C\u6210\u3002",
  unsupported: "\u5F53\u524D\u5BBF\u4E3B\u6682\u4E0D\u652F\u6301\u6570\u636E\u64CD\u4F5C\u3002",
  supportDetails: "\u5BBF\u4E3B\uFF1A{version} \xB7 {platform}",
  errorDetails: "\u8BE6\u60C5",
  ungrouped: "\u672A\u5206\u7EC4",
  idleAvailable: "\u672C\u673A\uFF1A\u5373\u65F6\u91CA\u653E\u53EF\u7528",
  idleUnavailable: "\u672C\u673A\uFF1A\u5373\u65F6\u91CA\u653E\u4E0D\u53EF\u7528",
  idleUnverified: "\u672C\u673A\uFF1A\u5373\u65F6\u91CA\u653E\u5C1A\u672A\u9A8C\u8BC1",
  idleObservation: "\u5F53\u524D\u63A5\u53E3\u68C0\u67E5\u7ED3\u679C\u3002\u5904\u7406\u524D\u4ECD\u4F1A\u6838\u5BF9\u6240\u9009\u4F1A\u8BDD\u7684\u72B6\u6001\u3002",
  probePass: "\u901A\u8FC7",
  probeFail: "\u4E0D\u53EF\u7528",
  probeUntested: "\u5C1A\u672A\u9A8C\u8BC1",
  purgeHistory: "\u6700\u8FD1\u6C38\u4E45\u5220\u9664\uFF08{n}\uFF09",
  purgeHistoryHint: "\u663E\u793A\u8FD1 30 \u5929\u5185\u6700\u591A 200 \u6761\u8BB0\u5F55\uFF0C\u5305\u542B\u4F1A\u8BDD ID\u3001\u786E\u8BA4\u6E05\u9664\u65F6\u95F4\u548C\u65E5\u5FD7\u5927\u5C0F\u3002",
  "status.moved": "\u5DF2\u79FB\u5165\u56DE\u6536\u7AD9",
  "status.pending": "\u5F85\u91CD\u542F\u5904\u7406",
  "status.restored": "\u5DF2\u6062\u590D",
  "status.purged": "\u5DF2\u6C38\u4E45\u6E05\u9664",
  "status.cancelled": "\u5DF2\u53D6\u6D88",
  "status.skipped": "\u5DF2\u8DF3\u8FC7",
  "status.failed": "\u5931\u8D25",
  checking: "\u6B63\u5728\u6838\u5BF9\u6240\u9009\u8BB0\u5F55\u2026",
  operationContinues: "\u5173\u95ED\u7A97\u53E3\u540E\uFF0C\u5DF2\u5F00\u59CB\u7684\u64CD\u4F5C\u4F1A\u7EE7\u7EED\u3002",
  listFailure: "\u65E0\u6CD5\u8BFB\u53D6\u5F53\u524D\u8BB0\u5F55\uFF0C\u8BF7\u5237\u65B0\u91CD\u8BD5\u3002",
  reasonActive: "\u6B64\u4F1A\u8BDD\u6216\u5173\u8054\u4EFB\u52A1\u6B63\u5728\u8FD0\u884C\uFF0C\u8BF7\u5B8C\u6210\u540E\u91CD\u65B0\u6838\u5BF9\u3002",
  reasonBusy: "\u5176\u4ED6\u8FDB\u7A0B\u6301\u6709\u4F1A\u8BDD\u5199\u9501\uFF0C\u8BF7\u5173\u95ED\u76F8\u5E94\u5B9E\u4F8B\u540E\u91CD\u65B0\u6838\u5BF9\u3002",
  reasonLoaded: "DSH \u4ECD\u6301\u6709\u6B64\u95F2\u7F6E\u4F1A\u8BDD\uFF0C\u6682\u4FDD\u7559\u5F85\u5904\u7406\uFF1B\u53EF\u4EE5\u53D6\u6D88\u7B49\u5F85\u5E76\u91CD\u65B0\u6838\u5BF9\u540E\u518D\u8BD5\uFF0C\u6216\u7B49\u4E0B\u6B21\u542F\u52A8\u590D\u67E5\u3002",
  reasonLifecycle: "DSH \u65E0\u6CD5\u786E\u8BA4\u6B64\u4F1A\u8BDD\u7684\u6301\u6709\u72B6\u6001\uFF0C\u8BF7\u5237\u65B0\u540E\u91CD\u65B0\u6838\u5BF9\u3002",
  reasonRelease: "DSH \u672A\u80FD\u91CA\u653E\u6B64\u95F2\u7F6E\u4F1A\u8BDD\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5\u3002",
  reasonChanged: "\u5F52\u6863\u72B6\u6001\u6216\u4F1A\u8BDD\u5185\u5BB9\u5DF2\u7ECF\u53D8\u5316\uFF0C\u8BF7\u91CD\u65B0\u9884\u89C8\u5E76\u786E\u8BA4\u3002",
  reasonRecovery: "\u5B58\u5728\u9700\u8981\u6062\u590D\u7684\u4E2D\u65AD\u64CD\u4F5C\uFF0C\u6062\u590D\u5B8C\u6210\u524D\u4E0D\u80FD\u7EE7\u7EED\u4FEE\u6539\u3002",
  reasonCancelReview: "\u8BF7\u518D\u6B21\u786E\u8BA4\u53D6\u6D88\uFF0C\u4EE5\u5904\u7406\u65E7\u7248\u4E2D\u65AD\u7684\u8BF7\u6C42\u3002\u5728\u6B64\u4E4B\u524D\uFF0C\u8FD9\u6761\u5F85\u5904\u7406\u8BB0\u5F55\u4F1A\u4FDD\u6301\u6682\u505C\u3002",
  reasonInterrupted: "\u4E0A\u6B21\u64CD\u4F5C\u5DF2\u4E2D\u65AD\uFF0C\u8BF7\u6838\u5BF9\u5F53\u524D\u72B6\u6001\u540E\u91CD\u65B0\u786E\u8BA4\u3002",
  reasonPending: "\u6B64\u4F1A\u8BDD\u5DF2\u5904\u4E8E\u5F85\u5904\u7406\u72B6\u6001\uFF0C\u8BF7\u53D6\u6D88\u7B49\u5F85\u5E76\u91CD\u65B0\u6838\u5BF9\u540E\u786E\u8BA4\u3002",
  reasonArchived: "\u53EA\u6709\u5DF2\u5F52\u6863\u4F1A\u8BDD\u53EF\u4EE5\u79FB\u5165\u56DE\u6536\u7AD9\u3002",
  reasonMissing: "\u6240\u9009\u8BB0\u5F55\u5DF2\u4E0D\u5B58\u5728\uFF0C\u8BF7\u5237\u65B0\u5217\u8868\u3002",
  reasonSide: "\u5173\u8054\u7684\u65C1\u652F\u5BF9\u8BDD\u9700\u8981\u4ECE\u539F\u4F1A\u8BDD\u6253\u5F00\uFF0C\u5DF2\u4FDD\u7559\u8FD9\u7EC4\u4F1A\u8BDD\u3002",
  reasonLineage: "\u5173\u8054\u4F1A\u8BDD\u7684\u5F52\u5C5E\u4E0D\u660E\u786E\uFF0C\u5DF2\u4FDD\u62A4\u6B64\u7EC4\u8BB0\u5F55\u3002",
  reasonPath: "\u5B58\u50A8\u4F4D\u7F6E\u6821\u9A8C\u5931\u8D25\uFF0C\u8BF7\u5237\u65B0\u540E\u91CD\u65B0\u6838\u5BF9\u3002",
  reasonConflict: "\u6062\u590D\u4F4D\u7F6E\u5DF2\u5B58\u5728\u6587\u4EF6\uFF0C\u8BF7\u68C0\u67E5\u8BE5\u4F4D\u7F6E\u540E\u91CD\u8BD5\u3002",
  reasonOverlap: "\u6240\u9009\u76EE\u6807\u5305\u542B\u540C\u4E00\u4E2A\u5173\u8054\u4F1A\u8BDD\uFF0C\u8BF7\u52FF\u91CD\u590D\u9009\u62E9\u540C\u7EC4\u8BB0\u5F55\u3002",
  reasonPlatform: "\u6B64\u7248\u672C\u652F\u6301 macOS \u548C Windows \u684C\u9762\u7AEF\u3002",
  reasonVersion: "\u5982\u9700\u4FDD\u7559\u5F53\u524D DSH \u7248\u672C\uFF0C\u8BF7\u9009\u7528\u517C\u5BB9\u7684\u63D2\u4EF6\u7248\u672C\u3002\u672C\u7248\u63D2\u4EF6\u652F\u6301 DSH \u684C\u9762\u7AEF {required}\u3002",
  reasonBackend: "\u9700\u8981\u4F7F\u7528\u5B98\u65B9 JSONL \u5B58\u50A8\u540E\u7AEF\u3002",
  reasonCapabilities: "\u6240\u9700\u7684 DSH \u670D\u52A1\u4E0D\u53EF\u7528\u6216\u4E0D\u517C\u5BB9\u3002",
  reasonInitialization: "\u56DE\u6536\u7AD9\u5B58\u50A8\u521D\u59CB\u5316\u5931\u8D25\uFF0C\u8BF7\u68C0\u67E5\u5BBF\u4E3B\u8BCA\u65AD\u540E\u91CD\u65B0\u52A0\u8F7D\u63D2\u4EF6\u3002",
  reasonStoreBusy: "\u5176\u4ED6 DSH \u8FDB\u7A0B\u6B63\u5728\u4F7F\u7528\u6B64\u56DE\u6536\u7AD9\uFF0C\u8BF7\u5173\u95ED\u76F8\u5E94\u5B9E\u4F8B\u540E\u7EE7\u7EED\u3002",
  reasonTransport: "DSH \u672A\u80FD\u8FD4\u56DE\u6709\u6548\u54CD\u5E94\uFF0C\u8BF7\u68C0\u67E5\u8FDE\u63A5\u5E76\u5237\u65B0\uFF0C\u6838\u5BF9\u5F53\u524D\u72B6\u6001\u3002",
  reasonOperation: "\u64CD\u4F5C\u672A\u80FD\u5B8C\u6210\uFF0C\u8BF7\u5237\u65B0\u5F53\u524D\u72B6\u6001\u540E\u518D\u91CD\u8BD5\u3002",
  reasonDamaged: "\u6B64\u8BB0\u5F55\u4E0D\u5B8C\u6574\u6216\u65E0\u6548\uFF0C\u53EF\u67E5\u770B\u8BE6\u60C5\u4E86\u89E3\u539F\u56E0\u3002",
  dataIssues: "{n} \u6761\u8BB0\u5F55\u6216\u5B58\u50A8\u533A\u57DF\u9700\u8981\u68C0\u67E5",
  dataIssuesHint: "\u8FD9\u4E9B\u8BB0\u5F55\u6682\u4E0D\u53EF\u9009\uFF0C\u53EF\u5C55\u5F00\u8BE6\u60C5\u67E5\u770B\u539F\u56E0\u3002",
  storagePrevious: "\u4E0A\u6B21\u626B\u63CF\u7ED3\u679C\u3002",
  sort: "\u6392\u5E8F",
  sortDefault: "\u9ED8\u8BA4\u987A\u5E8F",
  sortSize: "\u6309\u5927\u5C0F\u4ECE\u5927\u5230\u5C0F",
  storageHost: "DSH \u5B58\u50A8",
  storageHostScan: "\u626B\u63CF DSH \u5B58\u50A8",
  storageWorkspace: "\u5DE5\u4F5C\u533A",
  storageWorkspaceChoose: "\u8BF7\u9009\u62E9\u5DE5\u4F5C\u533A\u2026",
  storageWorkspaceScan: "\u626B\u63CF\u6240\u9009\u5DE5\u4F5C\u533A",
  storageScan: "\u626B\u63CF",
  storageMainDirectory: "{name}\uFF08\u4E3B\u76EE\u5F55\uFF09",
  storageWorkspaceHint: "\u9009\u62E9\u5DE5\u4F5C\u533A\u540E\u70B9\u51FB\u626B\u63CF\u3002",
  storageReadOnly: "\u53EA\u8BFB",
  storageScanning: "\u6B63\u5728\u8BFB\u53D6\u6587\u4EF6\u4FE1\u606F\u2026",
  storageCancel: "\u53D6\u6D88\u626B\u63CF",
  storageRefreshWorkspaces: "\u5237\u65B0\u5DE5\u4F5C\u533A\u5217\u8868",
  storageReasonBusy: "\u4E0A\u4E00\u6B21\u626B\u63CF\u4ECD\u5728\u7ED3\u675F\uFF0C\u8BF7\u7A0D\u5019\u518D\u626B\u63CF\u3002",
  storageReasonClosed: "\u63D2\u4EF6\u6B63\u5728\u505C\u6B62\uFF0C\u8BF7\u91CD\u65B0\u52A0\u8F7D\u540E\u518D\u626B\u63CF\u3002",
  storageReasonWorkspaceChanged: "\u626B\u63CF\u671F\u95F4\u5DE5\u4F5C\u533A\u53D1\u751F\u53D8\u5316\uFF0C\u8BF7\u5237\u65B0\u5DE5\u4F5C\u533A\u5217\u8868\uFF0C\u91CD\u65B0\u9009\u62E9\u540E\u518D\u626B\u63CF\u3002",
  storageReasonWorkspaceMissing: "\u6B64\u5DE5\u4F5C\u533A\u5DF2\u4E0D\u518D\u767B\u8BB0\uFF0C\u8BF7\u5237\u65B0\u5DE5\u4F5C\u533A\u5217\u8868\u540E\u91CD\u65B0\u9009\u62E9\u3002",
  storageReasonUnsafeWorkspace: "\u8BF7\u9009\u62E9\u53D7\u4FDD\u62A4\u7684 DSH \u5B58\u50A8\u4EE5\u5916\u7684\u9879\u76EE\u76EE\u5F55\uFF1B\u7528\u6237\u4E3B\u76EE\u5F55\u3001\u78C1\u76D8\u6839\u76EE\u5F55\u548C\u91CD\u5B9A\u5411\u8DEF\u5F84\u4E0D\u80FD\u4F5C\u4E3A\u5DE5\u4F5C\u533A\u626B\u63CF\u3002",
  storageCancelled: "\u626B\u63CF\u5DF2\u53D6\u6D88\u3002",
  storageFailed: "\u65E0\u6CD5\u8BFB\u53D6\u5B58\u50A8\u4FE1\u606F\uFF0C\u8BF7\u91CD\u65B0\u626B\u63CF\u3002",
  storageUnavailable: "\u5F53\u524D\u5BBF\u4E3B\u6682\u4E0D\u652F\u6301\u5B58\u50A8\u6982\u89C8\u3002",
  storageEmpty: "\u5F00\u59CB\u626B\u63CF\u540E\u67E5\u770B\u5B58\u50A8\u5206\u5E03",
  storageEmptyHint: "\u626B\u63CF DSH\uFF0C\u6216\u5728\u4E0A\u65B9\u9009\u62E9\u5DE5\u4F5C\u533A\u3002",
  storageMeasured: "\u5DF2\u7EDF\u8BA1\u6587\u4EF6\u5927\u5C0F",
  storageMetric: "\u6309\u6587\u4EF6\u5927\u5C0F\u7EDF\u8BA1\uFF0C\u91CD\u590D\u8DEF\u5F84\u4E0E\u786C\u94FE\u63A5\u5408\u5E76\u8BA1\u6570\u3002",
  storageComplete: "\u5B8C\u6574",
  storagePartial: "\u90E8\u5206",
  storagePartialHint: "\u5DF2\u7EDF\u8BA1\u90E8\u5206\u6587\u4EF6\uFF0C\u8BE6\u60C5\u53EF\u67E5\u770B\u626B\u63CF\u8BB0\u5F55\u3002",
  storageObserved: "\u7EDF\u8BA1\u4E8E {time} \xB7 \u7528\u65F6 {duration} \u6BEB\u79D2",
  storageWindow: "\u626B\u63CF\u5F00\u59CB\u4E8E {time}",
  storageFiles: "{unique} \u4E2A\u72EC\u7ACB\u6587\u4EF6 \xB7 {paths} \u4E2A\u6587\u4EF6\u8DEF\u5F84",
  storageDirectoryFiles: "{n} \u4E2A\u6587\u4EF6\u8DEF\u5F84",
  storageUnknown: "\u672A\u77E5",
  storageMissing: "\u672A\u627E\u5230",
  storageCategoryUnavailable: "\u4E0D\u53EF\u7528",
  storageCategoryComplete: "\u5B8C\u6574",
  storageCategoryPartial: "\u90E8\u5206",
  storageBreakdown: "\u5B58\u50A8\u5206\u7C7B",
  storageOverlap: "\u90E8\u5206\u5206\u7C7B\u5B58\u5728\u91CD\u53E0\uFF0C\u5927\u5C0F\u4E0D\u80FD\u76F4\u63A5\u76F8\u52A0\uFF1B\u4E0A\u65B9\u603B\u8BA1\u5DF2\u79FB\u9664\u80FD\u591F\u9A8C\u8BC1\u7684\u91CD\u590D\u9879\u3002",
  storageIdentity: "\u6709 {n} \u4E2A\u8DEF\u5F84\u65E0\u6CD5\u9A8C\u8BC1\u6587\u4EF6\u6807\u8BC6\uFF0C\u53EF\u80FD\u65E0\u6CD5\u5B8C\u6574\u8BC6\u522B\u91CD\u590D\u9879\u3002",
  storageDeduplicated: "\u5DF2\u5408\u5E76\u8BA1\u6570\uFF1A\u91CD\u590D\u786C\u94FE\u63A5 {links} \u4E2A\uFF0C\u91CD\u590D\u8DEF\u5F84 {paths} \u4E2A\u3002",
  storageTypeBreakdown: "\u6587\u4EF6\u7C7B\u578B",
  storageFileCount: "{n} \u4E2A\u6587\u4EF6",
  storageUpdated: "\u7EDF\u8BA1\u4E8E {time}",
  storageOtherLocations: "\u5176\u4ED6\u4F4D\u7F6E\uFF08{n}\uFF09",
  storageUnavailableCount: "{n} \u5904\u4E0D\u53EF\u7528",
  storageScanDetails: "\u7EDF\u8BA1\u8BE6\u60C5",
  storageKindDependencies: "\u4F9D\u8D56\u76EE\u5F55",
  storageKindBuild: "\u6784\u5EFA\u76EE\u5F55",
  storageKindVersionControl: "\u7248\u672C\u63A7\u5236",
  storageKindLogs: "\u65E5\u5FD7",
  storageKindMedia: "\u56FE\u7247\u3001\u97F3\u89C6\u9891",
  storageKindArchives: "\u538B\u7F29\u5305",
  storageKindCode: "\u4EE3\u7801\u4E0E\u914D\u7F6E",
  storageKindDocuments: "\u6587\u6863",
  storageKindOther: "\u5176\u4ED6\u6587\u4EF6",
  storageDetails: "\u8BE6\u60C5",
  storageLargest: "\u5927\u6587\u4EF6",
  storageDirectories: "\u4E00\u7EA7\u76EE\u5F55",
  storageRootFiles: "\u6839\u76EE\u5F55\u4E0B\u7684\u6587\u4EF6",
  storageDirectoryShare: "\u6309\u8DEF\u5F84\u7EDF\u8BA1\uFF0C\u5171 {size}",
  storageDirectoryMore: "\u66F4\u591A\u6761\u76EE\uFF08{n}\uFF09",
  storageDirectoryMetric: "\u76EE\u5F55\u5927\u5C0F\u6309\u6587\u4EF6\u8DEF\u5F84\u7EDF\u8BA1\u3002\u540C\u4E00\u6587\u4EF6\u7684\u591A\u4E2A\u786C\u94FE\u63A5\u4F1A\u5206\u522B\u8BA1\u5165\u6240\u5728\u76EE\u5F55\u3002",
  storageNoFiles: "\u6B64\u5206\u7C7B\u5C1A\u672A\u7EDF\u8BA1\u5230\u6587\u4EF6\u3002",
  storageNoDirectories: "\u6682\u65E0\u76EE\u5F55\u7EDF\u8BA1\u3002",
  storageSource: "\u6765\u6E90\u672A\u77E5",
  storageProvenance: "\u6587\u4EF6\u7C7B\u578B\u4F9D\u636E\u76EE\u5F55\u540D\u548C\u6269\u5C55\u540D\u8BC6\u522B\u3002",
  storageNotSnapshot: "\u626B\u63CF\u671F\u95F4\u6587\u4EF6\u53EF\u80FD\u53D8\u5316\uFF0C\u7ED3\u679C\u53CD\u6620\u672C\u6B21\u89C2\u5BDF\u65F6\u6BB5\uFF0C\u5E76\u975E\u56FA\u5B9A\u5FEB\u7167\u3002",
  storageIssues: "\u626B\u63CF\u8BF4\u660E",
  storageOtherIssue: "\u90E8\u5206\u6761\u76EE\u65E0\u6CD5\u7EDF\u8BA1\uFF08{code}\uFF09\u3002",
  storageIssueTime: "\u5DF2\u8FBE\u5230\u65F6\u95F4\u4E0A\u9650",
  storageIssueEntries: "\u5DF2\u8FBE\u5230\u6761\u76EE\u6570\u91CF\u4E0A\u9650",
  storageIssueDepth: "\u5DF2\u8FBE\u5230\u76EE\u5F55\u6DF1\u5EA6\u4E0A\u9650",
  storageIssueCancelled: "\u626B\u63CF\u5DF2\u53D6\u6D88",
  storageIssueLink: "\u5DF2\u8DF3\u8FC7\u7B26\u53F7\u94FE\u63A5",
  storageIssueDevice: "\u5DF2\u8DF3\u8FC7\u5176\u4ED6\u5377",
  storageIssueSpecial: "\u5DF2\u8DF3\u8FC7\u7279\u6B8A\u6587\u4EF6",
  storageIssueChanged: "\u626B\u63CF\u671F\u95F4\u6587\u4EF6\u6216\u76EE\u5F55\u53D1\u751F\u53D8\u5316",
  storageIssueUnreadable: "\u65E0\u6CD5\u8BFB\u53D6\u6587\u4EF6\u6216\u76EE\u5F55",
  storageIssueRoot: "\u5B58\u50A8\u4F4D\u7F6E\u4E0D\u53EF\u7528",
  storageIssueSize: "\u65E0\u6CD5\u7CBE\u786E\u8868\u793A\u6587\u4EF6\u5927\u5C0F",
  storageIssueMemory: "\u6B64\u7D22\u5F15\u5B58\u4E8E\u5185\u5B58\uFF0C\u6CA1\u6709\u53EF\u7EDF\u8BA1\u7684\u78C1\u76D8\u6587\u4EF6\u3002",
  storageSkipped: "\u8DF3\u8FC7\u6216\u65E0\u6CD5\u786E\u8BA4\u7684\u6761\u76EE",
  storageCounterSymlinks: "\u7B26\u53F7\u94FE\u63A5 {n}",
  storageCounterUnreadable: "\u65E0\u6CD5\u8BFB\u53D6 {n}",
  storageCounterChanged: "\u53D1\u751F\u53D8\u5316 {n}",
  storageCounterUnsupported: "\u4E0D\u652F\u6301 {n}",
  storageCounterCrossDevice: "\u5176\u4ED6\u5377 {n}",
  storageCounterDepth: "\u6DF1\u5EA6\u9650\u5236 {n}",
  storageCounterHardlinks: "\u91CD\u590D\u786C\u94FE\u63A5 {n}",
  storageCounterPaths: "\u91CD\u590D\u8DEF\u5F84 {n}",
  storageCounterExcluded: "\u5DF2\u5355\u72EC\u5206\u7C7B\u7684\u8DEF\u5F84 {n}",
  storageCategorySessions: "\u4F1A\u8BDD\u65E5\u5FD7",
  storageCategoryTrash: "\u56DE\u6536\u7AD9",
  storageCategoryStaging: "\u64CD\u4F5C\u6682\u5B58",
  storageCategoryReceipts: "\u64CD\u4F5C\u56DE\u6267",
  storageCategoryOperations: "\u64CD\u4F5C\u8BB0\u5F55",
  storageCategoryAttachments: "\u9644\u4EF6",
  storageCategoryCache: "DSH \u7F13\u5B58",
  storageCategoryAttachmentCache: "\u9644\u4EF6\u7F13\u5B58",
  storageCategorySpill: "\u6EA2\u51FA\u6587\u4EF6",
  storageCategorySettings: "DSH \u8BBE\u7F6E",
  storageCategoryWorkspace: "\u5DE5\u4F5C\u533A\u6587\u4EF6",
  storageCategoryProfiles: "\u63D2\u4EF6\u73AF\u5883",
  storageCategorySearch: "\u641C\u7D22\u7D22\u5F15",
  storageCategoryOther: "\u5176\u4ED6 DSH \u6587\u4EF6"
};
function localizeReason(code, message, t) {
  const keys = {
    active: "reasonActive",
    busy: "reasonBusy",
    "host-loaded": "reasonLoaded",
    "ambiguous-lifecycle": "reasonLifecycle",
    "release-failed": "reasonRelease",
    "source-changed": "reasonChanged",
    "stale-preview": "reasonChanged",
    "preview-expired": "previewExpired",
    "recovery-required": "reasonRecovery",
    "cancel-review-required": "reasonCancelReview",
    "operation-interrupted": "reasonInterrupted",
    "purge-interrupted": "reasonInterrupted",
    "already-pending": "reasonPending",
    "not-archived": "reasonArchived",
    "session-missing": "reasonMissing",
    "missing-session": "reasonMissing",
    "session-not-found": "reasonMissing",
    "side-conversation": "reasonSide",
    "dependent-session": "reasonLineage",
    "ambiguous-lineage": "reasonLineage",
    "ambiguous-workspace": "reasonLineage",
    "unsafe-path": "reasonPath",
    "unsafe-lock": "reasonPath",
    "unknown-file": "reasonPath",
    "unknown-artifact": "reasonPath",
    "path-conflict": "reasonConflict",
    "restore-conflict": "reasonConflict",
    "overlapping-targets": "reasonOverlap",
    "store-busy": "reasonStoreBusy",
    "request-failed": "reasonTransport",
    "list-failed": "reasonTransport",
    "operation-failed": "reasonOperation",
    "invalid-session": "reasonDamaged",
    "corrupt-state": "reasonDamaged",
    "entry-unavailable": "reasonDamaged",
    "update-in-progress": "updateWaiting",
    "update-restart-required": "updateRestart"
  };
  const key = code ? keys[code] : void 0;
  return key ? t(key) : message;
}
function diagnosticRows(items, identity) {
  const occurrences = /* @__PURE__ */ new Map();
  return items.map((item) => {
    const signature = identity(item);
    const occurrence = occurrences.get(signature) ?? 0;
    occurrences.set(signature, occurrence + 1);
    return { item, key: JSON.stringify([signature, occurrence]) };
  });
}
function supportReason(status, t) {
  const message = status.reason;
  const reasonKeys = { "host-platform": "reasonPlatform", "session-backend": "reasonBackend", "session-services": "reasonCapabilities", "workspace-services": "reasonCapabilities", "projection-services": "reasonCapabilities" };
  if (status.reasonCode === "host-version") return t("reasonVersion", { required: SUPPORTED_DSH_VERSION_LABEL });
  if (status.reasonCode && reasonKeys[status.reasonCode]) return t(reasonKeys[status.reasonCode]);
  if (!message) return t("reasonCapabilities");
  if (message.startsWith("Only macOS")) return t("reasonPlatform");
  if (!isSupportedDshVersion(status.version) && message.startsWith("DSH Desktop ") && message.includes(" is required;")) return t("reasonVersion", { required: SUPPORTED_DSH_VERSION_LABEL });
  if (message.includes("official JSONL")) return t("reasonBackend");
  if (message.includes("Another DSH process")) return t("reasonStoreBusy");
  if (message.startsWith("Archive storage could not be initialized")) return t("reasonInitialization");
  if (message.includes("unavailable") || message.includes("incompatible")) return t("reasonCapabilities");
  return message;
}
function HostCapability({ diagnostic, t }) {
  const reasons = idleReleaseReasons(t("dateLocale").startsWith("zh") ? "zh" : "en");
  const checks = idleReleaseChecks(t("dateLocale").startsWith("zh") ? "zh" : "en");
  const label = diagnostic.status === "available" ? "idleAvailable" : diagnostic.status === "unavailable" ? "idleUnavailable" : "idleUnverified";
  const statusKeys = { pass: "probePass", fail: "probeFail", untested: "probeUntested" };
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("section", { className: "dad-capability", children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("h3", { children: [
      t(label),
      diagnostic.reasonCode && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
        " \xB7 ",
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("code", { children: diagnostic.reasonCode })
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { children: t("idleObservation") }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("ul", { children: diagnostic.checks.map((check) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("li", { children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: t(statusKeys[check.status]) }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("code", { children: check.code }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: check.status === "fail" ? reasons[check.code] : checks[check.code] })
    ] }, check.code)) })
  ] });
}
function PurgeHistoryContent({ entries, t }) {
  if (!entries.length) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("details", { className: "dad-results dad-purge-history", children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("summary", { children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "dad-result-label", children: t("purgeHistory", { n: entries.length }) }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "dad-result-disclosure", "aria-hidden": "true", children: "\u2304" })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "dad-hint", children: t("purgeHistoryHint") }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("ul", { children: entries.map((entry) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("li", { children: /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("code", { children: entry.sessionId }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-meta", children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("time", { dateTime: isoTime(entry.purgedAt), children: formatTimestamp(entry.purgedAt, t) }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: formatBytes(entry.sizeBytes) }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: t("memberCount", { n: entry.memberCount }) })
      ] })
    ] }) }, entry.entryId)) })
  ] });
}
function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "\u2014";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KiB", "MiB", "GiB", "TiB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unit]}`;
}
function isoTime(timestamp) {
  const date = new Date(timestamp);
  return Number.isFinite(date.getTime()) ? date.toISOString() : void 0;
}
function ErrorNotice({ error, t, onRefresh, onRetry, disabled, Button }) {
  const message = error.uncertain ? t("unknown") : error.code === "preview-expired" ? t("previewExpired") : error.code === "list-failed" ? t("listFailure") : t("error");
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("section", { className: "dad-alert dad-error", role: "alert", children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { children: message }),
    !error.uncertain && error.code !== "preview-expired" && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("details", { children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("summary", { children: t("errorDetails") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { children: localizeReason(error.code, error.message, t) }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("code", { children: error.code })
    ] }),
    error.uncertain && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-actions", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Button, { size: "sm", variant: "outline", onClick: onRefresh, disabled, children: t("refresh") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Button, { size: "sm", variant: "outline", onClick: onRetry, disabled, children: t("retryRequest") })
    ] })
  ] });
}
var panelIcons = {
  archived: "M4 5h16v4H4zM6 9v11h12V9M10 13h4",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
  storage: "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM3 13h18M7 16.5h.01m3 0h.01",
  workspace: "M3 18V6a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z",
  refresh: "M20 5v5h-5M4 19v-5h5M19.7 10A8 8 0 0 0 6.2 6.2L4 8m16 8-2.2 1.8A8 8 0 0 1 4.3 14",
  restore: "M4 5h16v4H4zM6 9v11h12V9m-6 8v-5m-2 2 2-2 2 2"
};
function PanelIcon({ icon, size = 16 }) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("svg", { className: "dad-icon", width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.7", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", focusable: "false", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: panelIcons[icon] }) });
}
function EmptyState({ tab, t }) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-empty", children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "dad-empty-icon", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(PanelIcon, { icon: tab, size: 21 }) }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("strong", { children: t(tab === "archived" ? "noArchives" : "noTrash") }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { children: t(tab === "archived" ? "emptyArchivesHint" : "emptyTrashHint") })
  ] });
}
function workspaceLabel(workspace, t) {
  return workspace.mainDirectoryOnly ? t("storageMainDirectory", { name: workspace.title }) : workspace.title;
}
function storageCategoryTitle(category, t) {
  const names = {
    sessions: "storageCategorySessions",
    "session-logs": "storageCategorySessions",
    trash: "storageCategoryTrash",
    staging: "storageCategoryStaging",
    receipts: "storageCategoryReceipts",
    operations: "storageCategoryOperations",
    attachments: "storageCategoryAttachments",
    cache: "storageCategoryCache",
    "attachment-cache": "storageCategoryAttachmentCache",
    spill: "storageCategorySpill",
    settings: "storageCategorySettings",
    workspace: "storageCategoryWorkspace",
    profiles: "storageCategoryProfiles",
    search: "storageCategorySearch",
    other: "storageCategoryOther"
  };
  const key = names[category.kind];
  return category.kind === "workspace" && category.label ? category.label : t(key ?? "storageCategoryOther");
}
function storageIssue(code, t) {
  const keys = {
    "time-budget": "storageIssueTime",
    "entry-budget": "storageIssueEntries",
    "depth-limit": "storageIssueDepth",
    cancelled: "storageIssueCancelled",
    "link-skipped": "storageIssueLink",
    "cross-device-skipped": "storageIssueDevice",
    "special-file-skipped": "storageIssueSpecial",
    "entry-changed": "storageIssueChanged",
    "entry-disappeared": "storageIssueChanged",
    "directory-changed": "storageIssueChanged",
    "path-redirected": "storageIssueChanged",
    "root-changed": "storageIssueChanged",
    "entry-unreadable": "storageIssueUnreadable",
    "directory-unreadable": "storageIssueUnreadable",
    "root-unresolved": "storageIssueRoot",
    "unsafe-root": "storageIssueRoot",
    ENOENT: "storageIssueRoot",
    "size-unrepresentable": "storageIssueSize",
    "aggregate-size-limit": "storageIssueSize",
    "in-memory": "storageIssueMemory"
  };
  return keys[code] ? t(keys[code]) : t("storageOtherIssue", { code });
}
var counterLabels = {
  symlinks: "storageCounterSymlinks",
  unreadable: "storageCounterUnreadable",
  changed: "storageCounterChanged",
  unsupported: "storageCounterUnsupported",
  crossDevice: "storageCounterCrossDevice",
  depthLimit: "storageCounterDepth",
  duplicateHardlinks: "storageCounterHardlinks",
  duplicatePaths: "storageCounterPaths",
  excluded: "storageCounterExcluded"
};
var fileKindLabels = {
  dependencies: "storageKindDependencies",
  build: "storageKindBuild",
  "version-control": "storageKindVersionControl",
  logs: "storageKindLogs",
  media: "storageKindMedia",
  archives: "storageKindArchives",
  code: "storageKindCode",
  documents: "storageKindDocuments",
  other: "storageKindOther"
};
function FileKindsContent({ category, t, showHeading = true }) {
  const kinds = category.fileKinds?.filter((item) => item.fileCount > 0).toSorted((a, b) => b.fileBytes - a.fileBytes || a.kind.localeCompare(b.kind));
  if (!kinds?.length) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("section", { className: "dad-storage-kinds", "aria-label": t("storageTypeBreakdown"), children: [
    showHeading && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h3", { children: t("storageTypeBreakdown") }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("ul", { children: kinds.map((item) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("li", { children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: t(fileKindLabels[item.kind] ?? "storageKindOther") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("strong", { children: formatBytes(item.fileBytes) }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("small", { children: t("storageFileCount", { n: item.fileCount }) })
    ] }, item.kind)) })
  ] });
}
function StorageFileList({ files, t }) {
  return files.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "dad-hint", children: t("storageNoFiles") }) : /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("ul", { className: "dad-storage-paths", children: files.map((file) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("li", { children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("code", { children: file.relativePath }),
    file.kind && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "dad-file-kind", children: t(fileKindLabels[file.kind] ?? "storageKindOther") }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: formatBytes(file.sizeBytes) })
  ] }, file.relativePath)) });
}
function StorageDirectories({ category, t }) {
  return category.directories.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "dad-hint", children: t("storageNoDirectories") }) : /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("ul", { className: "dad-storage-paths", children: category.directories.map((directory) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("li", { children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("code", { children: directory.relativePath === "." ? t("storageRootFiles") : directory.relativePath }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: formatBytes(directory.fileBytes) }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("small", { children: t("storageDirectoryFiles", { n: directory.fileCount }) })
  ] }, directory.relativePath)) });
}
function WorkspaceFolders({ category, t }) {
  const directories = category.directories.toSorted((a, b) => b.fileBytes - a.fileBytes || a.relativePath.localeCompare(b.relativePath));
  if (!directories.length) return null;
  const total = category.referencedBytes;
  const listedBytes = directories.reduce((sum, directory) => sum + directory.fileBytes, 0);
  const showShares = total !== null && total > 0 && total < Number.MAX_SAFE_INTEGER && listedBytes <= total;
  const percent = new Intl.NumberFormat(t("dateLocale"), { style: "percent", maximumFractionDigits: 1 });
  const rows = directories.map((directory) => {
    const share = showShares ? directory.fileBytes / total : null;
    return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("li", { children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-folder-label", children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("code", { children: directory.relativePath === "." ? t("storageRootFiles") : directory.relativePath }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("small", { children: t("storageDirectoryFiles", { n: directory.fileCount }) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-folder-values", children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("strong", { children: formatBytes(directory.fileBytes) }),
        share !== null && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("small", { children: share > 0 && share < 1e-3 ? `<${percent.format(1e-3)}` : percent.format(share) })
      ] }),
      share !== null && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "dad-folder-track", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { style: { width: `${share * 100}%` } }) })
    ] }, directory.relativePath);
  });
  const visibleCount = 3;
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("section", { className: "dad-folder-ranking", "aria-label": t("storageDirectories"), children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-folder-heading", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h3", { children: t("storageDirectories") }),
      showShares && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("small", { children: t("storageDirectoryShare", { size: formatBytes(total) }) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("ul", { children: rows.slice(0, visibleCount) }),
    rows.length > visibleCount && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("details", { className: "dad-storage-details", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("summary", { children: t("storageDirectoryMore", { n: rows.length - visibleCount }) }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("ul", { children: rows.slice(visibleCount) })
    ] }),
    total !== null && total !== category.fileBytes && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "dad-hint", children: t("storageDirectoryMetric") })
  ] });
}
var storageStatusKeys = { complete: "storageCategoryComplete", partial: "storageCategoryPartial", missing: "storageMissing", unavailable: "storageCategoryUnavailable" };
function StorageCategoryRow({ category, t }) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("details", { className: "dad-storage-category", "data-category": category.id, children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("summary", { children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("strong", { children: storageCategoryTitle(category, t) }),
      category.fileBytes !== null && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("small", { children: t("storageFileCount", { n: category.uniqueFileCount }) }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "dad-storage-category-size", children: category.fileBytes === null ? t("storageUnknown") : formatBytes(category.fileBytes) }),
      category.status !== "complete" && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "dad-badge", children: t(storageStatusKeys[category.status]) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-storage-category-body", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(FileKindsContent, { category, t }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h4", { children: t("storageLargest") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(StorageFileList, { files: category.largestFiles, t }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h4", { children: t("storageDirectories") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(StorageDirectories, { category, t })
    ] })
  ] });
}
function StorageResultContent({ result, t }) {
  const categories = result.categories.toSorted((a, b) => (b.fileBytes ?? -1) - (a.fileBytes ?? -1));
  const measured = result.categories.some((category) => category.fileBytes !== null);
  const workspace = result.workspaces.find((item) => item.id === result.workspaceId);
  const project = result.scope === "workspace" ? categories.find((category) => category.kind === "workspace" && category.fileBytes !== null) : void 0;
  const locations = categories.filter((category) => category !== project);
  const visible = locations.filter((category) => (category.fileBytes ?? 0) > 0);
  const other = locations.filter((category) => !(category.fileBytes !== null && category.fileBytes > 0));
  const unavailable = other.filter((category) => category.status === "unavailable" || category.status === "missing").length;
  const notes = categories.filter((category) => category.issues.length > 0 || Object.entries(counterLabels).some(([key]) => category.counters[key] > 0));
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-storage-result", children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("section", { className: "dad-storage-total", "aria-label": t("storageMeasured"), children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-storage-total-heading", children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "dad-storage-scope", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(PanelIcon, { icon: result.scope === "host" ? "storage" : "workspace" }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: result.scope === "host" ? t("storageHost") : workspace ? workspaceLabel(workspace, t) : t("storageWorkspace") })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "dad-badge", "data-partial": !result.complete, children: t(result.complete ? "storageComplete" : "storagePartial") })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "dad-muted", children: t("storageMeasured") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-storage-size-row", children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("strong", { className: "dad-storage-size", children: measured ? formatBytes(result.fileBytes) : t("storageUnknown") }),
        measured && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: t("storageFileCount", { n: result.uniqueFileCount }) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("time", { dateTime: isoTime(result.finishedAt), className: "dad-hint", children: t("storageUpdated", { time: formatTimestamp(result.finishedAt, t) }) }),
      !result.complete && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "dad-storage-partial", role: "status", children: t("storagePartialHint") })
    ] }),
    project && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-storage-workspace-details", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(WorkspaceFolders, { category: project, t }),
      project.fileKinds?.some((item) => item.fileCount > 0) && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("details", { className: "dad-info", children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("summary", { children: t("storageTypeBreakdown") }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "dad-info-body", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(FileKindsContent, { category: project, t, showHeading: false }) })
      ] }),
      project.largestFiles.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("details", { className: "dad-info", children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("summary", { children: t("storageLargest") }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "dad-info-body", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(StorageFileList, { files: project.largestFiles, t }) })
      ] })
    ] }),
    visible.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("section", { "aria-label": t("storageBreakdown"), className: "dad-storage-categories", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h3", { children: t("storageBreakdown") }),
      visible.map((category) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(StorageCategoryRow, { category, t }, category.id))
    ] }),
    other.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("details", { className: "dad-storage-other", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("summary", { children: [
        t("storageOtherLocations", { n: other.length }),
        unavailable > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "dad-badge", children: t("storageUnavailableCount", { n: unavailable }) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "dad-storage-categories", children: other.map((category) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(StorageCategoryRow, { category, t }, category.id)) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("details", { className: "dad-storage-scan-details dad-storage-details", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("summary", { children: t("storageScanDetails") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("p", { className: "dad-hint", children: [
        t("storageMetric"),
        " ",
        t("storageProvenance")
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "dad-hint", children: t("storageFiles", { unique: result.uniqueFileCount, paths: result.fileCount }) }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "dad-hint", children: t("storageObserved", { time: formatTimestamp(result.finishedAt, t), duration: Math.round(result.durationMs) }) }),
      result.categories.some((category) => category.overlaps.length > 0) && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "dad-hint", children: t("storageOverlap") }),
      (result.duplicateHardlinks > 0 || result.duplicatePaths > 0) && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "dad-hint", children: t("storageDeduplicated", { links: result.duplicateHardlinks, paths: result.duplicatePaths }) }),
      result.identityUnknown > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "dad-hint", children: t("storageIdentity", { n: result.identityUnknown }) }),
      notes.map((category) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-storage-category-notes", children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h4", { children: storageCategoryTitle(category, t) }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("ul", { className: "dad-storage-notes", children: [
          Object.entries(counterLabels).filter(([key]) => category.counters[key] > 0).map(([key, label]) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("li", { children: t(label, { n: category.counters[key] }) }, key)),
          diagnosticRows(category.issues, (issue) => JSON.stringify([issue.code, issue.relativePath])).map(({ item: issue, key }) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("li", { children: [
            storageIssue(issue.code, t),
            issue.relativePath && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
              " \xB7 ",
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("code", { children: issue.relativePath })
            ] })
          ] }, key))
        ] })
      ] }, category.id))
    ] })
  ] });
}
function StorageContent({ state, workspaces: workspaces2, controller, supported, t, Button }) {
  const workspaceId = (0, import_react2.useId)();
  const available = supported && controller.storageAvailable;
  const errorKeys = {
    "scan-busy": "storageReasonBusy",
    "scan-closed": "storageReasonClosed",
    "workspace-changed": "storageReasonWorkspaceChanged",
    "workspace-not-found": "storageReasonWorkspaceMissing",
    "unsafe-workspace": "storageReasonUnsafeWorkspace",
    "scan-cancelled": "storageCancelled",
    "unsupported-host": "storageUnavailable"
  };
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-storage", children: [
    !available && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "dad-alert", role: "status", children: t("storageUnavailable") }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-storage-controls", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-storage-host", children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "dad-storage-scope", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(PanelIcon, { icon: "storage" }),
          t("storageHost")
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-storage-fields", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "dad-badge", children: t("storageReadOnly") }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Button, { variant: "outline", "aria-label": t("storageHostScan"), disabled: !available || state.scanning, onClick: () => {
            void controller.scanStorage("host");
          }, children: t("storageScan") })
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-storage-workspace", children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "dad-storage-scope", htmlFor: workspaceId, children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(PanelIcon, { icon: "workspace" }),
          t("storageWorkspace")
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-storage-fields", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("select", { id: workspaceId, value: state.workspaceId, disabled: !available, onChange: (event) => controller.setStorageWorkspace(event.target.value), children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("option", { value: "", children: t("storageWorkspaceChoose") }),
            workspaces2.map((workspace) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("option", { value: workspace.id, children: workspaceLabel(workspace, t) }, workspace.id))
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Button, { variant: "outline", "aria-label": t("storageWorkspaceScan"), disabled: !available || state.scanning || !workspaces2.some((workspace) => workspace.id === state.workspaceId), onClick: () => {
            void controller.scanStorage("workspace");
          }, children: t("storageScan") })
        ] })
      ] })
    ] }),
    state.scanning && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-storage-scanning", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "dad-storage-scope", role: "status", children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "dad-scan-indicator", "aria-hidden": "true" }),
        t("storageScanning")
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Button, { size: "sm", variant: "ghost", onClick: controller.cancelStorage, children: t("storageCancel") })
    ] }),
    state.cancelled && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "dad-hint", role: "status", children: t("storageCancelled") }),
    state.error && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("section", { className: "dad-alert dad-error", role: "alert", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { children: t("storageFailed") }),
      errorKeys[state.error.code] && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { children: t(errorKeys[state.error.code]) }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("details", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("summary", { children: t("errorDetails") }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("code", { children: state.error.code })
      ] })
    ] }),
    state.result && (state.scanning || state.error || state.cancelled) && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "dad-hint", role: "status", children: t("storagePrevious") }),
    state.result ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(StorageResultContent, { result: state.result, t }) : !state.scanning && !state.error && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-empty dad-storage-empty", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "dad-empty-icon", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(PanelIcon, { icon: "storage", size: 21 }) }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("strong", { children: t("storageEmpty") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { children: t("storageEmptyHint") })
    ] })
  ] });
}
function PreviewContent({ preview, t }) {
  const included = preview.items.filter((item) => item.disposition !== "blocked");
  const ready = included.filter((item) => item.disposition === "ready").length;
  const pending = included.length - ready;
  const blocked = preview.items.length - included.length;
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-preview", children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("dl", { className: "dad-review-totals", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("dt", { children: t("previewCount") }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("dd", { children: preview.items.length })
      ] }),
      included.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("dt", { children: t("previewMembers") }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("dd", { children: included.reduce((sum, item) => sum + item.memberIds.length, 0) })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("dt", { children: t("previewSize") }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("dd", { children: formatBytes(included.reduce((sum, item) => sum + item.sizeBytes, 0)) })
        ] })
      ] })
    ] }),
    preview.items.length > 1 && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("p", { className: "dad-review-status", children: [
      ready > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: t("previewReady", { n: ready }) }),
      pending > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: t("previewPending", { n: pending }) }),
      blocked > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("strong", { children: t("previewBlocked", { n: blocked }) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("ul", { className: "dad-preview-list", children: preview.items.map((item) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("li", { children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-row-title", children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("strong", { children: item.title || item.sessionId }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: `dad-pill dad-pill-${item.disposition}`, children: t(item.disposition === "ready" ? "ready" : item.disposition === "pending" ? "pendingPreview" : "blocked") })
      ] }),
      item.disposition !== "blocked" && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-meta", children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: t("memberCount", { n: item.memberIds.length }) }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: formatBytes(item.sizeBytes) })
      ] }),
      (item.disposition === "pending" || item.message) && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "dad-item-reason", children: item.disposition === "pending" ? t("previewPendingHint") : localizeReason(item.code, item.message, t) })
    ] }, item.id)) }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("section", { className: `dad-boundary${preview.action === "purge" ? " dad-boundary-danger" : ""}`, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "dad-boundary-icon", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(PanelIcon, { icon: preview.action === "restore" ? "restore" : "trash", size: 20 }) }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("strong", { children: t("scopeTitle") }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { children: t("scope") })
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "dad-expiry", children: t("expires", { time: formatTimestamp(preview.expiresAt, t) }) })
  ] });
}
function ResultContent({ result, t, retry, disabled, Button, isCurrent = true }) {
  const hasProblems = result.counts.failed > 0 || result.counts.skipped > 0;
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("details", { className: "dad-results", "aria-label": t("result"), open: isCurrent && hasProblems || void 0, children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("summary", { children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "dad-result-label", children: t("result") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: hasProblems ? "dad-result-summary dad-result-attention" : "dad-result-summary", role: "status", children: t("resultSummary", result.counts) }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "dad-result-disclosure", "aria-label": t("resultDetails"), children: "\u2304" })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("ul", { children: result.items.map((item) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("li", { children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("strong", { children: item.title || item.id }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: `dad-result-status dad-result-${item.status}`, children: t(`status.${item.status}`) }),
        item.message && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { children: localizeReason(item.code, item.message, t) })
      ] }),
      item.status === "failed" && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Button, { size: "sm", variant: "outline", disabled, onClick: () => retry(item.id), children: t("retry") })
    ] }, item.id)) })
  ] });
}
function ArchiveDialog({ controller, primitives, t, updates }) {
  const state = (0, import_react2.useSyncExternalStore)(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(ArchiveDialogView, { state, controller, primitives, t, ...updates ? { updates } : {} });
}
function ArchiveDialogView({ state, controller, primitives, t, updates }) {
  const { Button, Checkbox, Modal } = primitives;
  const tabsId = (0, import_react2.useId)();
  const tabs = ["archived", "trash", "storage"];
  const tabRefs = (0, import_react2.useRef)([]);
  const backAnchor = (0, import_react2.useRef)(null);
  const pendingActions = (0, import_react2.useRef)(null);
  const archivedItems = state.tab === "archived" && state.overview ? archivedRows(state.overview, state.sort) : [];
  const trashItems = state.tab === "trash" && state.overview ? trashRows(state.overview, state.sort) : [];
  const archivedPage = pageItems(archivedItems, state.page);
  const trashPage = pageItems(trashItems, state.page);
  const eligible = state.tab === "archived" ? archivedPage.filter((item) => !item.pending) : state.tab === "trash" ? trashPage : [];
  const requested = new Set(state.selected);
  const selected = eligible.filter((item) => requested.has(item.id));
  const selectedSet = new Set(selected.map((item) => item.id));
  const selectedSize = formatBytes(selected.reduce((total, item) => total + item.sizeBytes, 0));
  const allSelected = eligible.length > 0 && selected.length === eligible.length;
  const partialSelection = selected.length > 0 && !allSelected;
  const pages = pageCount(state);
  const supported = state.overview?.support.supported === true;
  const uncertain = state.uncertainRequest;
  const locked = state.busy || state.loading || uncertain || state.maintenance;
  const preview = state.preview;
  const previewId = preview?.id;
  const [, updateExpiry] = (0, import_react2.useState)(0);
  const recentResult = state.overview?.recentResults[0];
  const idleRelease = state.overview?.support.idleRelease;
  const showListControls = state.tab === "archived" ? archivedItems.length > 0 : trashItems.length > 0;
  const actionTitle = { trash: "moveTitle", restore: "restoreTitle", purge: "purgeTitle" };
  const actionDescription = { trash: "moveDescription", restore: "restoreDescription", purge: "purgeDescription" };
  const actionConfirm = { trash: "confirmTrash", restore: "confirmRestore", purge: "confirmPurge" };
  (0, import_react2.useEffect)(() => {
    if (!state.open || !preview || preview.expiresAt <= Date.now()) return;
    const timer = setTimeout(() => updateExpiry((value) => value + 1), Math.min(2147483647, preview.expiresAt - Date.now() + 1));
    return () => clearTimeout(timer);
  }, [state.open, preview]);
  (0, import_react2.useEffect)(() => {
    if (!state.open) return;
    if (previewId) backAnchor.current?.querySelector("button")?.focus();
    else tabRefs.current[["archived", "trash", "storage"].indexOf(state.tab)]?.focus();
  }, [state.open, previewId, state.tab]);
  (0, import_react2.useEffect)(() => {
    if (state.pendingMenuId) pendingActions.current?.querySelector("button")?.focus();
  }, [state.pendingMenuId]);
  const changeTab = (tab, focus = false) => {
    controller.setTab(tab);
    if (focus) tabRefs.current[tabs.indexOf(tab)]?.focus();
  };
  const footer = preview ? /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { ref: backAnchor, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Button, { variant: "outline", disabled: state.busy || uncertain, onClick: controller.dismissPreview, "data-modal-autofocus": "", children: t("back") }) }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Button, { variant: "primary", icon: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(PanelIcon, { icon: preview.action === "restore" ? "restore" : "trash" }), className: preview.action === "purge" ? "dad-danger-confirm" : void 0, disabled: locked || !supported || !canExecutePreview(preview), onClick: () => {
      void controller.confirm();
    }, children: t(actionConfirm[preview.action]) })
  ] }) : state.tab === "storage" ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Button, { variant: "outline", onClick: controller.close, children: t("close") }) : /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "dad-selection", "aria-live": "polite", "aria-atomic": "true", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("strong", { children: t("selected", { n: selected.length }) }),
      selected.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: state.tab === "archived" ? t("estimatedSize", { size: selectedSize }) : selectedSize })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-footer-actions", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Button, { variant: "outline", onClick: controller.close, children: t("close") }),
      state.tab === "archived" ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Button, { variant: "primary", icon: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(PanelIcon, { icon: "trash" }), disabled: locked || !supported || selected.length === 0, onClick: () => {
        void controller.preview("trash");
      }, children: t("moveSelected") }) : /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Button, { variant: "outline", className: "dad-danger", icon: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(PanelIcon, { icon: "trash" }), disabled: locked || !supported || selected.length === 0, onClick: () => {
          void controller.preview("purge");
        }, children: t("purgeSelected") }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Button, { variant: "primary", icon: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(PanelIcon, { icon: "restore" }), disabled: locked || !supported || selected.length === 0, onClick: () => {
          void controller.preview("restore");
        }, children: t("restoreSelected") })
      ] })
    ] })
  ] });
  const versionRow = updates && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "dad-version-row", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(UpdateCard, { controller: updates, Button, t, archiveBusy: state.busy || state.loading || uncertain }) });
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Modal, { open: state.open, onClose: controller.close, title: preview ? t(actionTitle[preview.action]) : t("title"), ...preview ? { description: t(actionDescription[preview.action]) } : {}, closeLabel: t("close"), className: "dad-dialog", contentClassName: "dad-content", footer: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "dad-footer", children: footer }), children: /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-shell", children: [
    !preview && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-toolbar", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "dad-tabs", role: "tablist", "aria-label": t("title"), onKeyDown: (event) => {
        if (locked) return;
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const index = tabs.indexOf(state.tab);
        changeTab(event.key === "Home" ? "archived" : event.key === "End" ? "storage" : tabs[(index + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length], true);
      }, children: tabs.map((tab, index) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("button", { ref: (element) => {
        tabRefs.current[index] = element;
      }, type: "button", role: "tab", id: `${tabsId}-${tab}`, "aria-controls": `${tabsId}-panel`, "aria-selected": state.tab === tab, tabIndex: state.tab === tab ? 0 : -1, disabled: locked, "data-modal-autofocus": state.tab === tab && !state.pendingMenuId ? "" : void 0, onClick: () => changeTab(tab), children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(PanelIcon, { icon: tab }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: t(tab) }),
        tab !== "storage" && state.overview && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "dad-count", children: state.overview[tab].length })
      ] }, tab)) }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Button, { size: "sm", variant: "outline", icon: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(PanelIcon, { icon: "refresh" }), disabled: state.loading || state.busy, onClick: () => {
        void controller.refresh();
      }, children: t(state.tab === "storage" ? "storageRefreshWorkspaces" : "refresh") })
    ] }),
    state.maintenance && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "dad-muted", role: "status", children: t("updateWaiting") }),
      !preview && versionRow
    ] }),
    state.error && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(ErrorNotice, { error: uncertain ? { ...state.error, uncertain: true } : state.error, t, onRefresh: () => {
      void controller.refresh();
    }, onRetry: () => {
      void controller.retryUncertain();
    }, disabled: state.busy || state.loading, Button }),
    state.overview && !supported && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("section", { className: "dad-alert", role: "status", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("strong", { children: t("unsupported") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { children: supportReason(state.overview.support, t) }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("small", { children: t("supportDetails", { version: state.overview.support.version, platform: state.overview.support.platform }) })
    ] }),
    !!state.overview?.issues?.length && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("details", { className: "dad-alert dad-record-issues", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("summary", { children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("strong", { children: t("dataIssues", { n: state.overview.issues.length }) }) }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { children: t("dataIssuesHint") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("ul", { children: diagnosticRows(state.overview.issues, (issue) => JSON.stringify([issue.scope, issue.id, issue.code, issue.message])).map(({ item: issue, key }) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("li", { children: [
        t(issue.scope === "archive" ? "archived" : "trash"),
        issue.id && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
          " \xB7 ",
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("code", { children: issue.id })
        ] }),
        " \u2014 ",
        localizeReason(issue.code, issue.message, t),
        " ",
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("code", { children: issue.code })
      ] }, key)) })
    ] }),
    state.busy && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "dad-progress", role: "status", children: t("working") }),
    preview ? /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(PreviewContent, { preview, t }),
      preview.expiresAt <= Date.now() && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "dad-muted", role: "status", children: t("previewExpired") })
    ] }) : /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
      state.tab === "storage" ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { role: "tabpanel", id: `${tabsId}-panel`, "aria-labelledby": `${tabsId}-storage`, "aria-busy": state.storage.scanning, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(StorageContent, { state: state.storage, workspaces: state.overview?.storageWorkspaces ?? [], controller, supported, t, Button }) }) : /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { role: "tabpanel", id: `${tabsId}-panel`, "aria-labelledby": `${tabsId}-${state.tab}`, "aria-busy": state.loading, className: "dad-list-panel", children: [
        state.result && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(ResultContent, { result: state.result, t, retry: (id) => {
          void controller.retryItem(id);
        }, disabled: locked || !supported, Button }),
        showListControls && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-list-heading", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-select-tools", children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { ref: (element) => {
              const checkbox = element?.querySelector('input[type="checkbox"]');
              if (checkbox) checkbox.indeterminate = partialSelection;
            }, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Checkbox, { checked: allSelected, disabled: locked || !supported || eligible.length === 0, onChange: controller.selectAll, label: t(pages > 1 ? "selectPage" : "selectAll", { n: eligible.length }) }) }),
            selected.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Button, { variant: "ghost", size: "sm", disabled: locked || !supported, onClick: (event) => {
              event.currentTarget.parentElement?.querySelector('input[type="checkbox"]')?.focus();
              controller.selectAll(false);
            }, children: t("clearSelection") })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: "dad-sort", children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: t("sort") }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("select", { value: state.sort, disabled: locked, onChange: (event) => controller.setSort(event.target.value), children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("option", { value: "default", children: t("sortDefault") }),
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("option", { value: "size-desc", children: t("sortSize") })
            ] })
          ] })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-list", "data-populated": showListControls, children: [
          state.loading && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { role: "status", children: t("loading") }),
          !state.loading && state.overview && state.overview[state.tab].length === 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(EmptyState, { tab: state.tab, t }),
          state.tab === "archived" ? archivedPage.map((item) => {
            const targeted = state.pendingMenuId === item.id;
            const contextId = targeted ? `${tabsId}-pending-context` : void 0;
            return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-row", "data-selected": selectedSet.has(item.id), "data-pending": item.pending === true, "data-menu-target": targeted || void 0, children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-row-main", children: [
                /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-row-head", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Checkbox, { checked: selectedSet.has(item.id), disabled: locked || !supported || item.pending === true, onChange: () => controller.toggle(item.id), label: item.title || item.id }),
                  /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "dad-row-size", children: formatBytes(item.sizeBytes) })
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-meta", id: contextId, children: [
                  /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "dad-workspace", children: item.workspace || t("ungrouped") }),
                  item.descendantCount > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "dad-badge", children: t("childCount", { n: item.descendantCount }) }),
                  item.pending && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "dad-badge dad-badge-pending", children: t("pending") })
                ] }),
                item.pending && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "dad-pending", children: t("pendingHint") })
              ] }),
              item.pending && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-row-actions", ref: targeted ? pendingActions : void 0, children: [
                /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
                  Button,
                  {
                    size: "sm",
                    variant: "outline",
                    disabled: locked || !supported,
                    "data-modal-autofocus": targeted ? "" : void 0,
                    "aria-label": `${t("reviewPending")} \xB7 ${item.title || item.id}`,
                    "aria-describedby": contextId,
                    onClick: () => {
                      void controller.reviewPending(item.id);
                    },
                    children: t("reviewPending")
                  }
                ),
                /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Button, { size: "sm", variant: "ghost", disabled: locked || !supported, "aria-label": `${t("cancelPending")} \xB7 ${item.title || item.id}`, "aria-describedby": contextId, onClick: () => {
                  void controller.cancelPending([item.id]);
                }, children: t("cancelPending") })
              ] })
            ] }, item.id);
          }) : trashPage.map((item) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "dad-row", "data-selected": selectedSet.has(item.id), children: /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-row-main", children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-row-head", children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Checkbox, { checked: selectedSet.has(item.id), disabled: locked || !supported, onChange: () => controller.toggle(item.id), label: item.title || item.sessionId }),
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "dad-row-size", children: formatBytes(item.sizeBytes) })
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-meta", children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("time", { dateTime: isoTime(item.trashedAt), children: formatTimestamp(item.trashedAt, t) }),
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "dad-badge", children: t("memberCount", { n: item.memberCount }) })
            ] })
          ] }) }, item.id))
        ] }),
        pages > 1 && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("nav", { className: "dad-pagination", "aria-label": t("pages"), children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Button, { size: "sm", variant: "ghost", disabled: locked || state.page === 0, onClick: () => controller.setPage(state.page - 1), children: t("previousPage") }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: t("pageNumber", { page: state.page + 1, pages }) }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Button, { size: "sm", variant: "ghost", disabled: locked || state.page + 1 >= pages, onClick: () => controller.setPage(state.page + 1), children: t("nextPage") })
        ] }),
        state.tab === "trash" && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(PurgeHistoryContent, { entries: state.overview?.purgeHistory ?? [], t })
      ] }),
      (state.tab !== "storage" || idleRelease) && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("details", { className: "dad-info dad-help", children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("summary", { children: t("helpAndDiagnostics") }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "dad-info-body", children: [
          state.tab === "archived" && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { children: t("archivedHint") }),
          state.tab === "trash" && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("p", { children: [
            t("retention"),
            " ",
            t("trashHint")
          ] }),
          idleRelease && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(HostCapability, { diagnostic: idleRelease, t }),
          state.tab !== "storage" && !state.result && recentResult && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(ResultContent, { result: recentResult, t, retry: (id) => {
            void controller.retryItem(id);
          }, disabled: locked || !supported, Button, isCurrent: false })
        ] })
      ] }),
      !state.maintenance && versionRow
    ] }),
    (state.busy || uncertain) && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "dad-muted", children: t("operationContinues") })
  ] }) });
}
var CLIENT_CSS = UPDATE_CSS + `
.dad-capability h3{color:var(--dad-primary);font-size:12px;font-weight:600;overflow-wrap:anywhere}
.dad-capability p{margin:6px 0}.dad-capability ul{margin:6px 0 0;padding:0;list-style:none}.dad-capability li{display:flex;flex-wrap:wrap;gap:4px 9px;padding:5px 0;border-bottom:1px solid var(--dad-border)}.dad-capability li:last-child{border:0}.dad-capability li>span:first-child{min-width:70px}.dad-capability code{overflow-wrap:anywhere}
.dad-purge-history>.dad-hint{padding:8px 12px}.dad-purge-history li code{overflow-wrap:anywhere}.dad-purge-history .dad-meta{padding-left:0}.dad-purge-history .dad-result-disclosure{margin-left:auto}
.dad-info{border:1px solid var(--dad-border);border-radius:9px;font-size:12px}.dad-info>summary{display:flex;align-items:center;gap:8px;min-height:36px;padding:6px 11px;box-sizing:border-box;list-style:none;cursor:pointer;color:var(--dad-primary);font-weight:500;overflow-wrap:anywhere}.dad-info>summary::-webkit-details-marker{display:none}.dad-info>summary::before{content:'\u203A';flex:none;width:10px;text-align:center;font-size:17px;color:var(--dad-muted)}.dad-info[open]>summary::before{transform:rotate(90deg)}.dad-info[open]>summary{border-bottom:1px solid var(--dad-border)}.dad-info-body{display:flex;flex-direction:column;gap:10px;padding:10px 12px;color:var(--dad-muted);overflow-wrap:anywhere}.dad-info>summary:hover,.dad-record-issues>summary:hover{background:color-mix(in srgb,var(--dad-primary) 4%,transparent)}.dad-info>summary:focus-visible,.dad-record-issues>summary:focus-visible{outline:2px solid var(--dsw-alias-button-primary-bg,#2878e0);outline-offset:2px;border-radius:7px}
.dad-help>summary{color:var(--dad-muted)}.dad-record-issues>summary{cursor:pointer}.dad-record-issues[open]>summary{margin-bottom:7px}.dad-record-issues ul{margin:5px 0;padding-left:18px}.dad-version-row{border-top:1px solid var(--dad-border);padding-top:2px}
.dad-footer,.dad-footer-actions{display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:8px;min-width:0}
.dad-footer{width:100%;gap:8px 14px}.dad-footer button{white-space:normal;text-align:center}
.dad-dialog{width:min(780px,calc(100vw - 32px));max-width:calc(100vw - 32px)}
.dad-content{max-height:min(65vh,560px);overflow:auto}
.dad-shell{--dad-border:var(--dsw-alias-border-l1,#8883);--dad-muted:var(--dsw-alias-label-secondary,GrayText);--dad-primary:var(--dsw-alias-label-primary,CanvasText);--dad-surface:var(--dsw-alias-bg-layer-1,#8881);--dad-accent:color-mix(in srgb,#a36acb 62%,var(--dad-primary));display:flex;flex-direction:column;gap:14px;min-width:0;color:var(--dad-primary);font-size:13px;line-height:1.5}
.dad-shell p,.dad-shell h3{margin:0}.dad-shell button{font:inherit}
.dad-icon{display:block;flex:none}
.dad-toolbar,.dad-actions,.dad-row-title,.dad-meta,.dad-list-heading,.dad-pagination{display:flex;align-items:center;gap:10px}
.dad-toolbar{justify-content:space-between;gap:10px 16px;flex-wrap:wrap}
.dad-toolbar>button{margin-left:auto}
.dad-tabs{display:flex;gap:3px;padding:3px;border:1px solid var(--dad-border);border-radius:11px;background:var(--dad-surface);min-width:0;max-width:100%}
.dad-tabs button{display:flex;align-items:center;gap:7px;min-height:34px;border:1px solid transparent;background:transparent;color:var(--dad-muted);padding:5px 10px;font-size:13px;font-weight:500;border-radius:8px;cursor:pointer}
.dad-tabs button[aria-selected=true]{color:var(--dad-primary);border-color:var(--dad-border);background:var(--dsw-alias-bg-base,Canvas)}
.dad-tabs button:not(:disabled):not([aria-selected=true]):hover{color:var(--dad-primary);background:color-mix(in srgb,var(--dad-primary) 5%,transparent)}
.dad-tabs button:focus-visible,.dad-row:focus-within{outline:2px solid var(--dsw-alias-button-primary-bg,#2878e0);outline-offset:-2px}
.dad-tabs button:disabled{cursor:default;opacity:.55}
.dad-count{display:inline-flex;align-items:center;justify-content:center;min-width:18px;padding:1px 5px;border-radius:6px;background:color-mix(in srgb,var(--dad-primary) 7%,transparent);font-size:11px;font-weight:600;font-variant-numeric:tabular-nums}
.dad-list-panel{display:flex;flex-direction:column;gap:10px;min-width:0}
.dad-select-tools{display:flex;flex-wrap:wrap;align-items:center;gap:2px 8px}.dad-select-tools>span{display:inline-flex}.dad-select-tools button{font-size:12px}
.dad-list-heading{justify-content:space-between;gap:12px;padding:1px 2px;color:var(--dad-muted);font-size:12px}
.dad-list{display:flex;flex-direction:column;min-width:0}
.dad-list[data-populated=true]{border:1px solid var(--dad-border);border-radius:11px;overflow:hidden}
.dad-list[data-populated=true]>p{padding:10px 12px;color:var(--dad-muted)}
.dad-list>p+.dad-row,.dad-row+.dad-row{border-top:1px solid var(--dad-border)}
.dad-row{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:12px;background:var(--dad-surface);transition:background .15s}
.dad-row[data-selected=true]{background:color-mix(in srgb,var(--dad-accent) 8%,var(--dad-surface));box-shadow:inset 3px 0 var(--dad-accent)}
.dad-row[data-menu-target=true]{box-shadow:inset 3px 0 var(--dsw-alias-button-primary-bg,Highlight)}
.dad-row[data-selected=false]:hover{background:color-mix(in srgb,var(--dad-primary) 3%,var(--dad-surface))}
.dad-row-main{flex:1;min-width:0}.dad-row-head{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:baseline;gap:10px}.dad-row-head>label{min-width:0;align-items:flex-start;font-size:13px;font-weight:550;overflow-wrap:anywhere}.dad-row-head>label>span{min-width:0;overflow-wrap:anywhere}.dad-row-size{font-size:12px;color:var(--dad-muted);font-weight:500;white-space:nowrap;font-variant-numeric:tabular-nums;text-align:right}
.dad-meta{gap:5px 10px;flex-wrap:wrap;margin-top:4px;padding-left:25px;color:var(--dad-muted);font-size:12px;line-height:1.45}.dad-meta>span,.dad-meta>time{overflow-wrap:anywhere}.dad-workspace{max-width:55%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dad-badge{padding:1px 7px;border-radius:6px;background:color-mix(in srgb,var(--dad-primary) 6%,transparent);font-size:11px}.dad-badge-pending{border:1px solid var(--dad-border);background:transparent}
.dad-pending{margin:6px 0 0 25px!important;color:var(--dad-muted);font-size:11px;line-height:1.5}.dad-row-actions{display:flex;flex-direction:column;align-items:flex-end;gap:5px;flex-shrink:0;margin-top:1px}.dad-row-actions>button{max-width:190px;white-space:normal;text-align:right}
.dad-hint,.dad-expiry{color:var(--dad-muted);font-size:11px;line-height:1.5}.dad-hint{padding:1px 2px}.dad-pagination{align-self:flex-end;flex-shrink:0;gap:5px;font-size:11px;color:var(--dad-muted)}.dad-pagination button{padding:1px 5px;min-height:22px}.dad-pagination>span{font-variant-numeric:tabular-nums;white-space:nowrap}
.dad-selection{display:inline-flex;align-items:baseline;flex-wrap:wrap;gap:2px 8px;margin-right:auto;font-size:12px;color:var(--dsw-alias-label-secondary,GrayText);font-variant-numeric:tabular-nums}.dad-selection strong{font-weight:500}.dad-selection:has(>span) strong{color:var(--dsw-alias-label-primary,CanvasText)}.dad-selection>span{white-space:nowrap}
.dad-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;min-height:132px;padding:18px;text-align:center;border:1px dashed var(--dad-border);border-radius:12px;color:var(--dad-muted)}.dad-empty strong{color:var(--dad-primary);font-size:13px;font-weight:500}.dad-empty p{max-width:340px;font-size:12px}.dad-empty-icon{display:flex;align-items:center;justify-content:center;width:42px;height:42px;margin-bottom:5px;border:1px solid var(--dad-border);border-radius:13px;background:var(--dsw-alias-bg-layer-1,#8881)}
.dad-alert{padding:10px 12px;border:1px solid var(--dad-border);border-radius:10px;background:var(--dsw-alias-bg-layer-1,#8881);font-size:12px;line-height:1.6}.dad-alert p+p{margin-top:5px}.dad-alert details{margin-top:5px}.dad-alert code{font-size:11px;overflow-wrap:anywhere}
.dad-error{border-color:var(--dsw-alias-status-error,#bd3d3d)}.dad-actions{margin-top:8px;flex-wrap:wrap}.dad-progress{font-size:12px;padding:3px 0;color:var(--dad-muted)}.dad-muted{color:var(--dad-muted);font-size:12px;line-height:1.6}
.dad-review-totals{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:1px;margin:0;padding:1px;border-radius:10px;overflow:hidden;background:var(--dad-border)}
.dad-review-totals>div{display:flex;flex-direction:column;justify-content:space-between;gap:2px;padding:9px 12px;background:var(--dsw-alias-bg-base,Canvas)}.dad-review-totals dt{font-size:11px;color:var(--dad-muted);overflow-wrap:anywhere}.dad-review-totals dd{margin:0;font-size:17px;line-height:1.35;font-weight:600;font-variant-numeric:tabular-nums}
.dad-review-status{display:flex;align-items:center;flex-wrap:wrap;column-gap:12px;padding-top:8px;font-size:12px;color:var(--dad-muted)}.dad-review-status strong{font-weight:600;color:var(--dad-primary)}
.dad-preview-list,.dad-results ul{list-style:none;padding:0;margin:0}.dad-preview-list{display:flex;flex-direction:column;gap:7px;max-height:250px;overflow:auto;margin-top:12px;padding:2px 2px 3px}.dad-preview-list li{padding:12px;border:1px solid var(--dad-border);border-radius:10px;background:var(--dsw-alias-bg-layer-1,#88805)}.dad-preview-list .dad-meta{padding-left:0}.dad-row-title{justify-content:space-between;align-items:flex-start}.dad-row-title strong{font-size:13px;font-weight:500;overflow-wrap:anywhere}
.dad-pill{flex-shrink:0;font-size:10px;white-space:nowrap;border:1px solid var(--dad-border);border-radius:6px;padding:2px 7px;color:var(--dad-muted)}.dad-pill-ready{background:color-mix(in srgb,var(--dad-primary) 5%,transparent)}.dad-pill-blocked,.dad-result-attention{color:var(--dsw-alias-status-error,#bd3d3d)}.dad-item-reason{font-size:11px;line-height:1.5;margin-top:7px!important;color:var(--dad-muted);overflow-wrap:anywhere}
.dad-boundary{display:flex;align-items:flex-start;gap:10px;margin:13px 2px 10px;padding:11px 12px;border:1px solid var(--dad-border);border-radius:10px;font-size:11px;line-height:1.6;color:var(--dad-muted)}.dad-boundary-icon{display:flex;flex-shrink:0;margin-top:1px}.dad-boundary strong{display:block;margin-bottom:3px;font-size:11px;font-weight:600;color:var(--dad-primary)}.dad-boundary-danger{border-color:color-mix(in srgb,var(--dsw-alias-status-error,#bd3d3d) 30%,transparent)}.dad-boundary-danger .dad-boundary-icon{color:var(--dsw-alias-status-error,#bd3d3d)}.dad-expiry{padding:0 3px}
.dad-danger{color:var(--dsw-alias-status-error,#bd3d3d)!important}.dad-danger-confirm{background:#b91c1c!important;border-color:#b91c1c!important;color:#fff!important}.dad-danger-confirm:not(:disabled):hover{background:#991b1b!important}.dad-results{border:1px solid var(--dad-border);border-radius:10px;background:var(--dsw-alias-bg-layer-1,#88805);font-size:11px}.dad-results summary{display:flex;align-items:center;gap:10px;list-style:none;padding:10px 12px;cursor:pointer}.dad-results summary::-webkit-details-marker{display:none}.dad-results summary:focus-visible{outline:2px solid var(--dsw-alias-button-primary-bg,#2878e0);outline-offset:2px;border-radius:9px}.dad-result-label{font-weight:500;white-space:nowrap}.dad-result-summary{flex:1;color:var(--dad-muted);font-variant-numeric:tabular-nums}.dad-result-disclosure{font-size:16px;line-height:1;color:var(--dad-muted);transition:transform .15s}.dad-results[open] .dad-result-disclosure{transform:rotate(180deg)}.dad-results[open] summary{border-bottom:1px solid var(--dad-border)}.dad-results ul{padding:0 12px;max-height:190px;overflow:auto}.dad-results li{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding:9px 0;border-bottom:1px solid var(--dad-border)}.dad-results li:last-child{border-bottom:0}.dad-results li>div{min-width:0}.dad-results li strong{font-weight:500;overflow-wrap:anywhere}.dad-result-status{display:inline-block;margin-left:8px;font-size:10px;color:var(--dad-muted)}.dad-result-failed{color:var(--dsw-alias-status-error,#bd3d3d)}.dad-results li p{font-size:11px;line-height:1.5;margin-top:4px;overflow-wrap:anywhere}
.dad-sort{display:flex;align-items:center;gap:6px;margin-left:auto}.dad-shell select{max-width:100%;min-height:30px;padding:4px 26px 4px 8px;border:1px solid var(--dad-border);border-radius:7px;background:var(--dsw-alias-bg-base,Canvas);color:var(--dad-primary);font:inherit}.dad-shell select:focus-visible{outline:2px solid var(--dsw-alias-button-primary-bg,#2878e0);outline-offset:2px}.dad-shell select:disabled{opacity:.55}
.dad-storage,.dad-storage-result,.dad-storage-categories{display:flex;flex-direction:column;gap:10px}
.dad-storage-controls{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.5fr);gap:8px}
.dad-storage-host,.dad-storage-workspace{display:grid;gap:8px;padding:10px 12px;min-width:0;border:1px solid var(--dad-border);border-radius:10px;background:var(--dad-surface)}
.dad-storage-scope{display:flex;align-items:center;gap:7px;min-width:0;font-size:12px;font-weight:550}.dad-storage-scope>span{overflow-wrap:anywhere}
.dad-storage-fields{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0}
.dad-storage-host .dad-badge{color:var(--dad-muted)}.dad-storage-fields select{flex:1;min-width:0}
.dad-storage-fields button{flex:none}
.dad-storage-scanning{display:flex;align-items:center;justify-content:space-between;gap:8px;color:var(--dad-muted)}
.dad-scan-indicator{width:12px;height:12px;box-sizing:border-box;border:2px solid var(--dad-border);border-top-color:var(--dad-muted);border-radius:50%;animation:dad-scan-spin .8s linear infinite;flex:none}
@keyframes dad-scan-spin{to{transform:rotate(360deg)}}
.dad-storage-empty{min-height:120px}.dad-storage-total-heading .dad-badge[data-partial=true]{border:1px solid var(--dad-border);background:transparent}
.dad-storage-total{display:flex;flex-direction:column;align-items:flex-start;gap:5px;padding:14px 16px;border:1px solid var(--dad-border);border-radius:12px;background:var(--dsw-alias-bg-layer-1,#88805);font-size:12px}.dad-storage-total-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;margin-bottom:3px;font-weight:500}.dad-storage-total-heading>span:first-child{min-width:0;overflow-wrap:anywhere}.dad-storage-size-row{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap}.dad-storage-size-row>span{color:var(--dad-muted);font-size:11px}.dad-storage-size{font-size:28px;font-weight:600;letter-spacing:-.5px;font-variant-numeric:tabular-nums}.dad-storage-partial{font-size:11px;color:var(--dad-muted)}.dad-storage h3,.dad-storage-result h3{font-size:12px;font-weight:600;margin:0 0 4px}.dad-storage-category{border-bottom:1px solid var(--dad-border);font-size:12px}.dad-storage-category>summary{display:flex;align-items:center;gap:8px;padding:10px 2px;list-style:none;cursor:pointer}.dad-storage-category>summary::-webkit-details-marker{display:none}.dad-storage-category>summary::before{content:'\u203A';font-size:16px;color:var(--dad-muted);transform:rotate(0);width:10px;text-align:center}.dad-storage-category[open]>summary::before{transform:rotate(90deg)}.dad-storage-category>summary strong{flex:1;font-size:12px;font-weight:500;overflow-wrap:anywhere}.dad-storage-category>summary small{color:var(--dad-muted);font-size:10px;white-space:nowrap}.dad-storage-category-size{font-size:12px;font-variant-numeric:tabular-nums;white-space:nowrap}.dad-storage-category-body{padding:2px 4px 12px 20px}.dad-storage-category-body h4{font-size:11px;margin:10px 0 4px;font-weight:500}.dad-storage-category-body .dad-storage-kinds{margin-bottom:12px}.dad-storage-kinds ul{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;list-style:none;padding:0;margin:0}.dad-storage-kinds li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 8px;padding:8px 10px;border:1px solid var(--dad-border);border-radius:8px;font-size:11px}.dad-storage-kinds li>span{overflow-wrap:anywhere}.dad-storage-kinds li>strong{font-size:11px;font-weight:500;font-variant-numeric:tabular-nums;white-space:nowrap}.dad-storage-kinds li>small{grid-column:1/-1;color:var(--dad-muted);font-size:10px}.dad-storage-workspace-details{display:grid;gap:6px;min-width:0}.dad-storage-other{font-size:12px}.dad-storage-other>summary{display:flex;align-items:center;gap:8px;padding:8px 2px;cursor:pointer;color:var(--dad-muted)}.dad-storage-other>.dad-storage-categories{padding-left:8px}
.dad-storage-details{font-size:11px}.dad-storage-details summary{padding:5px 0;color:var(--dad-muted);cursor:pointer}.dad-storage-details summary:focus-visible,.dad-storage-category>summary:focus-visible,.dad-storage-other>summary:focus-visible{outline:2px solid var(--dsw-alias-button-primary-bg,#2878e0);outline-offset:2px;border-radius:4px}.dad-storage-scan-details{border-top:1px solid var(--dad-border);padding-top:5px}.dad-storage-scan-details>p{margin:5px 0}.dad-storage-category-notes h4{margin:10px 0 4px;font-size:11px;font-weight:500}.dad-storage-paths,.dad-storage-notes{list-style:none;margin:0;padding:0}.dad-storage-paths li{display:flex;align-items:baseline;gap:5px 10px;flex-wrap:wrap;border-bottom:1px solid var(--dad-border);padding:7px 0;font-size:11px}.dad-storage-paths li:last-child{border-bottom:0}.dad-storage-paths code{flex:1;min-width:100px;overflow-wrap:anywhere;font-size:11px}.dad-storage-paths small{width:100%;color:var(--dad-muted);font-size:10px}.dad-storage-paths li>span{font-variant-numeric:tabular-nums}.dad-storage-paths .dad-file-kind{font-size:10px;padding:1px 5px;border-radius:4px;background:var(--dsw-alias-bg-layer-1,#8881);color:var(--dad-muted);white-space:nowrap}.dad-storage-notes{color:var(--dad-muted)}.dad-storage-notes li{padding:2px 0;overflow-wrap:anywhere}.dad-storage-notes code{font-size:10px}
.dad-folder-ranking{min-width:0;padding:12px;border:1px solid var(--dad-border);border-radius:10px}
.dad-folder-heading,.dad-folder-label,.dad-folder-values{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;min-width:0}
.dad-folder-heading{justify-content:space-between;margin-bottom:4px}.dad-folder-heading h3{margin:0}
.dad-folder-ranking small{font-size:11px;color:var(--dad-muted)}.dad-folder-ranking ul{padding:0;margin:0;list-style:none}
.dad-folder-ranking li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 8px;align-items:baseline;padding:7px 0}
.dad-folder-label code{font:inherit;font-size:12px;overflow-wrap:anywhere}.dad-folder-values{justify-content:flex-end;font-variant-numeric:tabular-nums}
.dad-folder-values strong{font-size:12px;font-weight:550}.dad-folder-track{grid-column:1/-1;height:4px;border-radius:4px;overflow:hidden;background:var(--dad-border)}
.dad-folder-track>span{display:block;height:100%;border-radius:inherit;background:var(--dad-accent)}
@media(forced-colors:active){.dad-folder-track>span{background:Highlight;forced-color-adjust:none}.dad-row[data-selected=true]{outline:1px solid Highlight;outline-offset:-1px}}
.dad-folder-ranking>p{margin-top:6px}
@media(prefers-reduced-motion:reduce){.dad-row,.dad-result-disclosure{transition:none}.dad-scan-indicator{animation:none}}
@media(max-width:560px){
  .dad-dialog{width:calc(100vw - 20px);max-width:calc(100vw - 20px)}
  .dad-shell{gap:12px}.dad-toolbar{gap:8px}.dad-tabs{flex:1 1 100%;box-sizing:border-box;overflow-x:auto}
  .dad-tabs button{justify-content:center;gap:4px;padding:5px;flex:1 0 auto;font-size:12px;white-space:nowrap}
  .dad-tabs .dad-count{min-width:1.5em;box-sizing:border-box}
  .dad-list-heading{flex-wrap:wrap}.dad-sort{font-size:11px}.dad-row{padding:10px;gap:8px}.dad-workspace{max-width:100%}
  .dad-row[data-pending=true]{flex-wrap:wrap}.dad-row-actions{width:100%;flex-direction:row;flex-wrap:wrap;justify-content:flex-end}.dad-row-actions>button{max-width:100%}
  .dad-row-title{flex-wrap:wrap;gap:6px}.dad-results summary{flex-wrap:wrap;gap:4px 9px}.dad-result-summary{flex-basis:75%}.dad-result-disclosure{margin-left:auto}
  .dad-footer .dad-selection{flex-basis:100%}.dad-footer-actions{width:100%}
  .dad-version-row .dad-update-controls{flex-wrap:wrap;flex-shrink:1}.dad-version-row .dad-update-controls button{white-space:normal}
  .dad-storage-total-heading{align-items:flex-start}.dad-storage-category>summary small{display:none}.dad-storage-kinds ul{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media(max-width:440px){
  .dad-storage-controls{grid-template-columns:minmax(0,1fr)}
  .dad-tabs .dad-icon{display:none}
  .dad-review-totals>div{padding:8px}
}
`;

// src/update-client.ts
var UpdateClientController = class {
  constructor(api, archive, createId = () => globalThis.crypto.randomUUID()) {
    this.api = api;
    this.archive = archive;
    this.createId = createId;
  }
  state = { data: null, checking: false, installing: false, reviewId: null, error: null, uncertain: false };
  listeners = /* @__PURE__ */ new Set();
  disposed = false;
  checkGeneration = 0;
  checking;
  confirmation;
  interval;
  statusTimer;
  statusAttempts = 0;
  get available() {
    return typeof this.api.updates === "function" && typeof this.api.installUpdate === "function";
  }
  getSnapshot = () => this.state;
  subscribe = (listener) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  start() {
    if (!this.available || this.disposed || this.interval) return;
    void this.check();
    this.interval = setInterval(() => {
      void this.check();
    }, 15 * 6e4);
    this.interval.unref?.();
  }
  update(patch) {
    if (this.disposed) return;
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }
  accept(data) {
    const installation = data.installation;
    const settled = this.confirmation && installation?.requestId === this.confirmation.requestId && ["installed", "restart-required", "failed", "interrupted"].includes(installation.status);
    const protectedState = data.currentVersion !== data.installedVersion || installation?.status === "installing" || Boolean(this.confirmation && !settled && this.state.uncertain) || installation?.status === "restart-required" || installation?.status === "unknown";
    this.archive.setMaintenance(protectedState);
    this.update({
      data,
      reviewId: this.state.reviewId === data.candidate?.id && data.availability === "available" ? this.state.reviewId : null,
      ...settled ? { uncertain: false, installing: false, error: null } : {}
    });
    if (settled) this.confirmation = void 0;
  }
  scheduleStatus() {
    const waiting = this.state.uncertain || ["installing", "unknown"].includes(this.state.data?.installation?.status ?? "");
    if (!waiting) {
      if (this.statusTimer) clearTimeout(this.statusTimer);
      this.statusTimer = void 0;
      this.statusAttempts = 0;
      return;
    }
    if (this.disposed || this.statusTimer) return;
    const delay = this.statusAttempts < 10 ? 3e3 : this.statusAttempts < 30 ? 15e3 : 6e4;
    this.statusTimer = setTimeout(() => {
      this.statusTimer = void 0;
      this.statusAttempts++;
      void this.check();
    }, delay);
    this.statusTimer.unref?.();
  }
  async check(force = false) {
    if (this.disposed || !this.api.updates || this.state.installing) return;
    if (this.checking) return this.checking;
    if (force) this.statusAttempts = 0;
    const generation = ++this.checkGeneration;
    this.update({ checking: true, error: null });
    const task = (async () => {
      try {
        const data = await this.api.updates(force);
        if (generation !== this.checkGeneration || this.disposed) return;
        this.accept(data);
      } catch (error) {
        if (generation !== this.checkGeneration || this.disposed) return;
        this.update({ error: error instanceof ArchiveError ? error.code : "update-service-unavailable" });
      } finally {
        if (generation === this.checkGeneration) {
          this.update({ checking: false });
          this.scheduleStatus();
        }
      }
    })();
    this.checking = task;
    void task.finally(() => {
      if (this.checking === task) this.checking = void 0;
    }).catch(() => {
    });
    return task;
  }
  review = () => {
    const data = this.state.data;
    const archive = this.archive.getSnapshot();
    if (!data?.candidate || data.availability !== "available" || !data.canInstall || this.state.error || this.state.checking || this.state.installing || this.state.uncertain || archive.busy || archive.loading || archive.uncertainRequest || archive.maintenance) return;
    this.update({ reviewId: data.candidate.id, error: null });
  };
  cancelReview = () => {
    if (!this.state.installing) this.update({ reviewId: null });
  };
  async confirm() {
    const data = this.state.data;
    const archive = this.archive.getSnapshot();
    if (!this.api.installUpdate || !data?.candidate || this.state.reviewId !== data.candidate.id || data.availability !== "available" || !data.canInstall || this.state.error || this.state.installing || this.state.checking || this.state.uncertain || archive.busy || archive.loading || archive.uncertainRequest || archive.maintenance) return;
    this.confirmation = { candidateId: data.candidate.id, requestId: this.createId() };
    await this.install();
  }
  async retry() {
    if (!this.state.installing && this.state.uncertain && this.confirmation) await this.install();
  }
  async install() {
    const confirmation = this.confirmation;
    if (!confirmation || !this.api.installUpdate || this.disposed) return;
    this.checkGeneration++;
    this.archive.setMaintenance(true);
    this.update({ installing: true, checking: false, error: null, reviewId: null });
    try {
      const data = await this.api.installUpdate(confirmation.candidateId, confirmation.requestId);
      if (this.disposed) return;
      if (!data.installation || data.installation.requestId !== confirmation.requestId) throw new ClientTransportError("The update outcome was not recorded.");
      this.accept(data);
      this.update({ installing: false, uncertain: data.installation.status === "installing" || data.installation.status === "unknown" });
    } catch (error) {
      if (this.disposed) return;
      const uncertain = !(error instanceof ArchiveError);
      if (!uncertain) {
        this.confirmation = void 0;
        this.archive.setMaintenance(/^update-(in-progress|restart-required)$/.test(error.code));
      }
      this.update({ installing: false, uncertain, error: uncertain ? "update-outcome-unknown" : error.code });
    } finally {
      this.scheduleStatus();
    }
  }
  dispose() {
    this.disposed = true;
    this.checkGeneration++;
    if (this.interval) clearInterval(this.interval);
    if (this.statusTimer) clearTimeout(this.statusTimer);
    this.listeners.clear();
  }
};

// src/storage-classification.ts
var FILE_KINDS = ["dependencies", "build", "version-control", "logs", "media", "archives", "code", "documents", "other"];

// src/client.tsx
var import_jsx_runtime3 = require("react/jsx-runtime");
function object(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function identifier(value, maximum = 512) {
  return typeof value === "string" && value.length > 0 && value.length <= maximum && !value.includes("\0");
}
function oneOf(value, choices) {
  return typeof value === "string" && choices.includes(value);
}
function strings(value) {
  return Array.isArray(value) && value.every((item) => identifier(item));
}
function finite(value) {
  return typeof value === "number" && Number.isFinite(value);
}
function count(value) {
  return Number.isSafeInteger(value) && Number(value) >= 0;
}
function optionalText(value) {
  return value === void 0 || typeof value === "string";
}
function workspaces(value) {
  return Array.isArray(value) && value.every((item) => object(item) && identifier(item.id) && typeof item.title === "string" && (item.mainDirectoryOnly === void 0 || typeof item.mainDirectoryOnly === "boolean"));
}
function relativePath(value) {
  return typeof value === "string" && value.length > 0 && !value.includes("\0") && !value.startsWith("/") && !value.split("/").includes("..");
}
function fileKinds(value, fileBytes, fileCount) {
  if (value === void 0) return true;
  if (!Array.isArray(value) || value.length > FILE_KINDS.length || !value.every((kind) => object(kind) && oneOf(kind.kind, FILE_KINDS) && count(kind.fileBytes) && count(kind.fileCount) && Number(kind.fileCount) > 0) || new Set(value.map((kind) => kind.kind)).size !== value.length) return false;
  if (fileBytes === null) return value.length === 0 && fileCount === 0;
  const bytes = value.reduce((sum, kind) => sum + Number(kind.fileBytes), 0);
  const files = value.reduce((sum, kind) => sum + Number(kind.fileCount), 0);
  return count(bytes) && count(files) && bytes === fileBytes && files === fileCount;
}
function idleReleaseDiagnostics(value) {
  if (value === void 0) return true;
  const codes = Object.keys(IDLE_RELEASE_REFUSALS);
  if (!object(value) || !oneOf(value.status, ["available", "unavailable", "unverified"]) || value.reasonCode !== void 0 && !oneOf(value.reasonCode, codes) || !Array.isArray(value.checks) || value.checks.length !== codes.length || !value.checks.every((check) => object(check) && oneOf(check.code, codes) && oneOf(check.status, ["pass", "fail", "untested"])) || new Set(value.checks.map((check) => check.code)).size !== value.checks.length || !object(value.counts) || !["fibers", "effects", "labelPrefixes", "loadedSessions"].every((key) => count(value.counts[key]))) return false;
  if (value.status === "unavailable") return value.reasonCode !== void 0 && value.checks.some((check) => check.code === value.reasonCode && check.status === "fail");
  if (value.reasonCode !== void 0 || value.checks.some((check) => check.status === "fail")) return false;
  return value.status === "available" ? Number(value.counts.loadedSessions) > 0 && value.checks.every((check) => check.status === "pass") : value.checks.some((check) => check.status === "untested");
}
function purgeHistory(value) {
  const uuid = (id) => typeof id === "string" && /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(id);
  return value === void 0 || Array.isArray(value) && value.length <= 200 && value.every((entry) => object(entry) && uuid(entry.entryId) && identifier(entry.sessionId) && typeof entry.titleHash === "string" && /^[a-f\d]{64}$/.test(entry.titleHash) && count(entry.sizeBytes) && count(entry.memberCount) && entry.memberCount > 0 && entry.memberCount <= 1e3 && count(entry.purgedAt) && entry.purgedAt <= 864e13 && (entry.requestId === void 0 || uuid(entry.requestId))) && new Set(value.map((entry) => entry.entryId)).size === value.length;
}
function isOverview(value) {
  return object(value) && object(value.support) && typeof value.support.supported === "boolean" && typeof value.support.version === "string" && typeof value.support.platform === "string" && optionalText(value.support.reason) && optionalText(value.support.reasonCode) && idleReleaseDiagnostics(value.support.idleRelease) && Array.isArray(value.archived) && value.archived.every((item) => object(item) && identifier(item.id) && typeof item.title === "string" && typeof item.workspace === "string" && count(item.sizeBytes) && count(item.descendantCount) && (item.pending === void 0 || typeof item.pending === "boolean") && optionalText(item.pendingReason)) && Array.isArray(value.trash) && value.trash.every((item) => object(item) && identifier(item.id) && identifier(item.sessionId) && typeof item.title === "string" && count(item.trashedAt) && count(item.sizeBytes) && count(item.memberCount)) && Array.isArray(value.recentResults) && value.recentResults.every(isBatchResult) && (value.issues === void 0 || Array.isArray(value.issues) && value.issues.every((issue) => object(issue) && oneOf(issue.scope, ["archive", "trash"]) && (issue.id === void 0 || identifier(issue.id)) && typeof issue.code === "string" && typeof issue.message === "string")) && (value.storageWorkspaces === void 0 || workspaces(value.storageWorkspaces)) && purgeHistory(value.purgeHistory);
}
function isStorageOverview(value) {
  if (!object(value) || value.metric !== "logical-file-bytes" || !oneOf(value.scope, ["host", "workspace"]) || !workspaces(value.workspaces) || value.workspaceId !== void 0 && !identifier(value.workspaceId) || (value.scope === "workspace" ? !value.workspaceId : value.workspaceId !== void 0) || typeof value.complete !== "boolean" || !finite(value.durationMs) || value.durationMs < 0 || !["startedAt", "finishedAt", "fileBytes", "referencedBytes", "fileCount", "uniqueFileCount", "duplicateHardlinks", "duplicatePaths", "identityUnknown"].every((key) => count(value[key])) || !Array.isArray(value.categories)) return false;
  return value.categories.every((category) => object(category) && identifier(category.id) && identifier(category.kind) && (category.label === void 0 || typeof category.label === "string") && category.readOnly === true && oneOf(category.status, ["complete", "partial", "missing", "unavailable"]) && (category.fileBytes === null || count(category.fileBytes)) && (category.referencedBytes === null || count(category.referencedBytes)) && count(category.fileCount) && count(category.uniqueFileCount) && object(category.counters) && ["entries", "files", "directories", "symlinks", "unreadable", "changed", "unsupported", "crossDevice", "depthLimit", "duplicateHardlinks", "duplicatePaths", "identityUnknown", "excluded"].every((key) => count(category.counters[key])) && strings(category.overlaps) && fileKinds(category.fileKinds, category.fileBytes, category.uniqueFileCount) && Array.isArray(category.issues) && category.issues.every((issue) => object(issue) && typeof issue.code === "string" && (issue.relativePath === void 0 || relativePath(issue.relativePath))) && Array.isArray(category.largestFiles) && category.largestFiles.every((file) => object(file) && relativePath(file.relativePath) && count(file.sizeBytes) && file.source === "unknown" && (file.kind === void 0 || oneOf(file.kind, FILE_KINDS))) && Array.isArray(category.directories) && category.directories.every((directory) => object(directory) && relativePath(directory.relativePath) && count(directory.fileBytes) && count(directory.fileCount)));
}
function isPreview(value) {
  return object(value) && identifier(value.id, 100) && oneOf(value.action, ["trash", "restore", "purge"]) && finite(value.expiresAt) && Array.isArray(value.items) && value.items.every((item) => object(item) && identifier(item.id) && typeof item.title === "string" && identifier(item.sessionId) && strings(item.memberIds) && count(item.sizeBytes) && oneOf(item.disposition, ["ready", "pending", "blocked"]) && optionalText(item.code) && optionalText(item.message));
}
function isBatchResult(value) {
  return object(value) && identifier(value.operationId, 100) && oneOf(value.action, ["trash", "restore", "purge", "cancel"]) && object(value.counts) && ["succeeded", "pending", "skipped", "failed"].every((key) => count(value.counts[key])) && Array.isArray(value.items) && value.items.every((item) => object(item) && identifier(item.id) && typeof item.title === "string" && oneOf(item.status, ["moved", "pending", "restored", "purged", "cancelled", "skipped", "failed"]) && optionalText(item.code) && optionalText(item.message));
}
function isUpdateOverview(value) {
  const version = (v) => typeof v === "string" && /^\d+\.\d+\.\d+$/.test(v);
  if (!object(value) || !version(value.currentVersion) || !version(value.installedVersion) || typeof value.hostVersion !== "string" || !oneOf(value.availability, ["unknown", "current", "available", "incompatible", "error"]) || typeof value.canInstall !== "boolean" || value.checkedAt !== void 0 && !count(value.checkedAt) || value.nextCheckAt !== void 0 && !count(value.nextCheckAt) || value.code !== void 0 && typeof value.code !== "string") return false;
  if (value.managedBy !== void 0 && (!oneOf(value.managedBy, ["registry", "git"]) || value.canInstall || value.availability !== "unknown" || value.candidate !== void 0 || value.installation !== void 0)) return false;
  if (value.candidate !== void 0) {
    const c = value.candidate;
    if (!object(c) || !identifier(c.id) || !version(c.version) || typeof c.requiredDshVersion !== "string" || typeof c.publishedAt !== "string" || typeof c.notes !== "string" || c.notes.length > 64e3 || !count(c.assetBytes) || c.releaseUrl !== `https://github.com/QwQBiG/dsh-archive-delete/releases/tag/v${c.version}`) return false;
  }
  if (value.availability === "available" && value.candidate === void 0) return false;
  if (value.installation !== void 0) {
    const i = value.installation;
    if (!object(i) || !identifier(i.requestId, 100) || !version(i.version) || !oneOf(i.status, ["installing", "installed", "restart-required", "failed", "interrupted", "unknown"]) || i.code !== void 0 && typeof i.code !== "string") return false;
  }
  return true;
}
function createArchiveApi(transport = globalThis.fetch.bind(globalThis), baseUri, options = {}) {
  const base = baseUri ?? document.baseURI;
  const endpoint = new URL(API_PATH.replace(/^\//, ""), base).href;
  const timeoutMs = options.timeoutMs ?? 6e4;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2147483647) throw new RangeError("Invalid gateway request timeout.");
  const request = async (body, accepts, signal) => {
    if (signal?.aborted) throw signal.reason;
    const abort = new AbortController();
    let rejectInterrupted;
    const interrupted = new Promise((_resolve, reject) => {
      rejectInterrupted = reject;
    });
    const stop = (reason2) => {
      rejectInterrupted(reason2);
      abort.abort(reason2);
    };
    const cancel = () => stop(signal?.reason);
    signal?.addEventListener("abort", cancel, { once: true });
    const timer = setTimeout(() => stop(new ClientTransportError("The connection to DSH timed out.")), timeoutMs);
    try {
      const operation = (async () => {
        let response;
        try {
          response = await transport(endpoint, {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify(body),
            signal: abort.signal
          });
        } catch {
          if (abort.signal.aborted) throw abort.signal.reason;
          throw new ClientTransportError("The connection to DSH was interrupted.");
        }
        let envelope;
        try {
          envelope = await response.json();
        } catch {
          if (abort.signal.aborted) throw abort.signal.reason;
          throw new ClientTransportError("DSH returned an unreadable response.");
        }
        if (object(envelope) && envelope.ok === false && object(envelope.error) && typeof envelope.error.code === "string" && typeof envelope.error.message === "string") {
          if (envelope.error.uncertain !== void 0 && typeof envelope.error.uncertain !== "boolean") throw new ClientTransportError("DSH returned an unexpected response.");
          const mutation = body.action === "execute" || body.action === "cancelPending" || body.action === "installUpdate";
          if (mutation && (envelope.error.uncertain === true || envelope.error.uncertain === void 0 && envelope.error.code === "operation-failed"))
            throw new ClientUnconfirmedMutationError(envelope.error.code, envelope.error.message);
          if (mutation && envelope.error.uncertain === false) throw new ArchiveError(envelope.error.code, envelope.error.message, "not-started");
          throw new ArchiveError(envelope.error.code, envelope.error.message);
        }
        if (!response.ok || !object(envelope) || envelope.ok !== true || !accepts(envelope.value)) {
          throw new ClientTransportError("DSH returned an unexpected response.");
        }
        return envelope.value;
      })();
      return await Promise.race([operation, interrupted]);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
    }
  };
  return {
    list: () => request({ action: "list" }, isOverview),
    preview: (operation, ids) => request({ action: "preview", operation, ids }, isPreview),
    execute: (previewId, requestId) => request({ action: "execute", previewId, requestId }, isBatchResult),
    cancelPending: (ids, requestId) => request({ action: "cancelPending", ids, requestId }, isBatchResult),
    storage: (workspaceId, signal) => request({ action: "storage", ...workspaceId ? { workspaceId } : {} }, isStorageOverview, signal),
    updates: (force = false) => request({ action: "updates", force }, isUpdateOverview),
    installUpdate: (candidateId, requestId) => request({ action: "installUpdate", candidateId, requestId }, isUpdateOverview)
  };
}
function startClient(require2, apiFactory = () => createArchiveApi()) {
  const primitives = require2("@deepseek-ai/dsh-client-ui-primitives");
  return {
    name: "archive-delete-client",
    inject: ["slots", "locale", "workspaces"],
    apply(ctx) {
      const api = apiFactory();
      const controller = new ArchiveClientController(api);
      const updates = new UpdateClientController(api, controller);
      const disposers = [];
      ctx.effect(() => ctx.locale.register(CLIENT_NAMESPACE, { en, zh }), "archive-delete: locale");
      ctx.effect(() => {
        updates.start();
        return () => updates.dispose();
      }, "archive-delete: update checks");
      ctx.effect(() => {
        if (typeof document === "undefined") return () => {
        };
        const style = document.createElement("style");
        style.dataset.dshArchiveDelete = "";
        style.textContent = CLIENT_CSS;
        document.head.append(style);
        return () => style.remove();
      }, "archive-delete: styles");
      function MoveToTrashItem({ sessionId, useMenuOpenState, t }) {
        const [, setMenuOpen] = useMenuOpenState();
        const subscribe = (0, import_react3.useCallback)((listener) => ctx.workspaces.list.subscribe(listener), []);
        const snapshot = (0, import_react3.useCallback)(() => ctx.workspaces.list.getSnapshot().archivedSessionIds.includes(sessionId), [sessionId]);
        const archived = (0, import_react3.useSyncExternalStore)(subscribe, snapshot, snapshot);
        if (!archived) return null;
        return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          primitives.MenuItemButton,
          {
            separatorBefore: true,
            icon: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(primitives.IconTrashOutlineRegular, {}),
            onSelect: () => {
              setMenuOpen(false);
              void controller.open(sessionId);
            },
            children: t("menuTrash")
          }
        );
      }
      function Overlay({ t }) {
        return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(ArchiveDialog, { controller, primitives, t, updates });
      }
      const archiveBusy = () => {
        const state = controller.getSnapshot();
        return state.busy || state.loading || state.uncertainRequest;
      };
      function ConfigCard({ view, t }) {
        const busy = (0, import_react3.useSyncExternalStore)(controller.subscribe, archiveBusy, archiveBusy);
        if (view === "summary") return null;
        return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "dad-shell dad-config", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(primitives.Button, { variant: "primary", onClick: () => {
            void controller.open();
          }, children: t("manage") }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(UpdateCard, { controller: updates, Button: primitives.Button, t, archiveBusy: busy })
        ] });
      }
      disposers.push(ctx.slots.inject("sidebar.workspaces.session.menu.item", () => ctx.slots.register({
        name: "sidebar.workspaces.session.menu.item",
        id: "qwqbig.archive-delete.trash",
        order: 520,
        locale: CLIENT_NAMESPACE
      }, MoveToTrashItem)));
      disposers.push(ctx.slots.inject("shell.overlay", () => ctx.slots.register({
        name: "shell.overlay",
        id: "qwqbig.archive-delete.dialog",
        locale: CLIENT_NAMESPACE
      }, Overlay)));
      disposers.push(ctx.slots.inject("plugins.bundle.config", () => ctx.slots.register({
        name: "plugins.bundle.config",
        key: PACKAGE_NAME,
        locale: CLIENT_NAMESPACE
      }, ConfigCard)));
      ctx.effect(() => () => {
        controller.dispose();
        for (const dispose of disposers.reverse()) dispose();
      }, "archive-delete: client lifecycle");
    }
  };
}

    return module.exports.startClient(require);
  }
});
