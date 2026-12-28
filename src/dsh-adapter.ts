import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { lstat, mkdir, open, readFile, readdir, realpath } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, parse, relative, resolve, sep, win32 } from 'node:path';
import {
  ArchiveError, SUPPORTED_DSH_VERSION_LABEL, isSupportedDshVersion,
  type Activity, type ArchivedSession, type DataIssue, type DshAdapter, type JsonObject,
  type Lease, type LeaseResult, type SessionGroup, type SessionMember, type StorageWorkspace, type SupportStatus,
} from './contracts.js';
import { assertCanonicalStoragePath, assertLocalStoragePath, isWithin, samePath } from './filesystem.js';
import type { UsageRoot } from './storage-usage.js';
import { IDLE_RELEASE_REFUSALS, emptyIdleReleaseDiagnostics, type IdleReleaseCounts, type IdleReleaseDiagnostics, type IdleReleaseRefusal } from './host-diagnostics.js';
import { SQLITE_SIDECAR_SUFFIXES } from './storage-sqlite.js';

/** The small, version-pinned structural boundary around DSH's runtime services. */
interface Header extends JsonObject { id: string; version: number; createdAt: number }
interface Snapshot { header: Header; revision?: string; sizeBytes?: number; formatStatus?: string }
interface SnapshotCatalog { snapshots: Snapshot[]; issues: DataIssue[]; protectedIds: Set<string>; unidentified: boolean }
interface WorkspaceRecord { path?: string; defaultEnvironmentId?: string; title?: string; sessionIds: string[]; updatedAt?: string }
interface WorkspaceState { workspaceIds: string[]; archivedSessionIds: string[]; pinnedSessionIds: string[]; [key: string]: unknown }
interface Table {
  get(id: string): WorkspaceRecord | undefined;
  update(id: string, update: (record: WorkspaceRecord) => WorkspaceRecord): Promise<WorkspaceRecord>;
}
interface Registry {
  archivedSessionIds: string[];
  requireState(): WorkspaceState;
  requireTable(): Table;
  enqueueOperation<T>(operation: () => Promise<T>): Promise<T>;
  indexHeader(header: JsonObject): Promise<void>;
  indexHeaders(headers: JsonObject[]): Promise<void> | void;
  environments?: { get(id: string): unknown; mainDirectory(id: string): string };
  entities: Map<string, { record: WorkspaceRecord }>;
  headers: Map<string, unknown>;
  sessionPaths: Map<string, unknown>;
  missingSessionPaths: Set<string>;
  invalidSessionPaths: Map<string, unknown>;
  setState(state: WorkspaceState): Promise<void>;
}
interface Persistence {
  name?: string;
  root: string;
  list(): Promise<Snapshot[]>;
  stat(id: string): Promise<Snapshot | undefined>;
  open(id: string, access: 'read'): Promise<{ header: Header; inheritedEventCount: number; read(): Promise<{ events: unknown[] }>; close(): Promise<void> }>;
  locate(header: JsonObject): { kind: string; path: string } | undefined;
  findLog?(id: string): Promise<{ sourcePath?: string } | undefined>;
}
interface Sessions { get(id: string): unknown; flush?(session: unknown): Promise<boolean> }
interface LiveAgent {
  id: string; session: { header: JsonObject }; status: string;
  phase: { kind: string }; inbox: { hasPending: boolean };
}
interface AgentRegistry {
  get(id: string): LiveAgent | undefined;
  list(): LiveAgent[];
  isOwnedBy?(id: string, owner: LiveAgent): boolean;
  requireFactory(): { target: unknown };
}
interface NativeLifecycleSymbols { effect: symbol; original?: symbol }
type LifecycleFiber = Record<string, unknown>;
interface ReleasePlan { id: string; session: unknown; agent: LiveAgent; dispose: () => unknown }
type ReleaseInspection = { kind: 'verified'; plans: ReleasePlan[] } | { kind: 'unavailable'; reason: IdleReleaseRefusal; counts?: IdleReleaseCounts };
interface ReleaseRuntime {
  symbols: NativeLifecycleSymbols; agents: AgentRegistry; fibers: Set<LifecycleFiber>;
  loopContext: Record<string, unknown>; usesScopeOwnership: boolean;
}
type RuntimeInspection = { kind: 'verified'; runtime: ReleaseRuntime; report: IdleReleaseDiagnostics }
  | { kind: 'unavailable'; reason: IdleReleaseRefusal; report: IdleReleaseDiagnostics };
interface OwnerEffect { dispose: () => unknown; fiber: LifecycleFiber }
interface OwnerEffects { byLabel: Map<string, OwnerEffect[]>; counts: IdleReleaseCounts }
type ScopeOwnership = { owns(child: LiveAgent, owner: LiveAgent): boolean }
  | { reason: 'agent-state' | 'runtime-fibers' | 'lifecycle-owner-missing' | 'ambiguous-lifecycle' };
function probeCheck(report: IdleReleaseDiagnostics, code: IdleReleaseRefusal, status: 'pass' | 'fail'): void {
  report.checks.find(check => check.code === code)!.status = status;
}
function liveAgents(agents: AgentRegistry): LiveAgent[] | undefined {
  try {
    const live = agents.list();
    return Array.isArray(live) && !live.some(agent => !object(agent) || typeof agent.id !== 'string') ? live : undefined;
  } catch { return undefined; }
}
/** Undefined means the host has no registry ownership method. Null means the contract is malformed. */
function registryOwnershipMethod(agents: AgentRegistry): AgentRegistry['isOwnedBy'] | null {
  try {
    const method = agents.isOwnedBy;
    if (typeof method === 'function' || (method === undefined && !('isOwnedBy' in agents))) return method;
  } catch { /* A failed lookup cannot establish ownership. */ }
  return null;
}
function ownerEffects(runtime: ReleaseRuntime): OwnerEffects | undefined {
  const byLabel = new Map<string, OwnerEffect[]>();
  const counts: IdleReleaseCounts = { fibers: runtime.fibers.size, effects: 0, labelPrefixes: 0, loadedSessions: 0 };
  try {
    for (const fiber of runtime.fibers) {
      const disposables = fiber._disposables;
      if (!object(disposables) || typeof (disposables as Record<symbol, unknown>)[Symbol.iterator] !== 'function') return undefined;
      for (const dispose of disposables as unknown as Iterable<unknown>) {
        if (typeof dispose !== 'function') continue;
        counts.effects++;
        const metadata = (dispose as unknown as Record<symbol, unknown>)[runtime.symbols.effect];
        if (!object(metadata) || typeof metadata.label !== 'string') continue;
        if (!metadata.label.startsWith('agentLoop.lifecycle(')) continue;
        counts.labelPrefixes++;
        const matches = byLabel.get(metadata.label) ?? [];
        matches.push({ dispose: dispose as () => unknown, fiber }); byLabel.set(metadata.label, matches);
      }
    }
  } catch { return undefined; }
  return { byLabel, counts };
}
/** Cordis 4.1 attaches each lifecycle effect to its caller's fiber, separate from the agent's own scope. */
function scopeOwnership(runtime: ReleaseRuntime, live: LiveAgent[], effects: OwnerEffects): ScopeOwnership {
  const verifiedChain = (fiber: LifecycleFiber): Set<LifecycleFiber> | undefined => {
    const chain = new Set<LifecycleFiber>();
    let cursor = fiber;
    while (true) {
      if (!runtime.fibers.has(cursor) || chain.has(cursor)) return undefined;
      chain.add(cursor);
      const parent = object(cursor.parent) ? cursor.parent.fiber : undefined;
      if (!object(parent)) return undefined;
      if (parent === cursor) return chain;
      cursor = parent;
    }
  };
  const loopChain = object(runtime.loopContext.fiber) ? verifiedChain(runtime.loopContext.fiber) : undefined;
  const root = loopChain && [...loopChain].at(-1);
  if (!root) return { reason: 'runtime-fibers' };
  const scopes = new Map<LiveAgent, LifecycleFiber>();
  const scopedFibers = new Set<LifecycleFiber>();
  const ownerChains = new Map<LiveAgent, Set<LifecycleFiber>>();
  for (const agent of live) {
    const candidate: unknown = agent;
    if (!object(candidate) || candidate.loopCtx !== runtime.loopContext
      || runtime.agents.get(agent.id) !== agent
      || !object(candidate.ctx) || !object(candidate.scope) || candidate.scope.ctx !== candidate.ctx
      || typeof candidate.scope.rawDispose !== 'function' || !object(candidate.ctx.fiber)) return { reason: 'agent-state' };
    const scope = candidate.ctx.fiber;
    if (candidate.scope.rawDispose !== scope.dispose || !verifiedChain(scope)?.has(root) || scopedFibers.has(scope)) return { reason: 'runtime-fibers' };
    scopes.set(agent, scope); scopedFibers.add(scope);

    const matches = effects.byLabel.get(`agentLoop.lifecycle(${agent.id})`);
    if (!matches?.length) return { reason: 'lifecycle-owner-missing' };
    if (matches.length !== 1) return { reason: 'ambiguous-lifecycle' };
    const chain = verifiedChain(matches[0]!.fiber);
    // A live agent cannot own its own creation or be outside the runtime root.
    if (!chain?.has(root) || chain.has(scope)) return { reason: 'runtime-fibers' };
    ownerChains.set(agent, chain);
  }
  return { owns(child, owner) {
    const scope = scopes.get(owner);
    return scope !== undefined && ownerChains.get(child)?.has(scope) === true;
  } };
}
interface ProjectionSnapshot { asOfSeq?: number; values: Record<string, unknown> }
interface Projections {
  restore(rows: object, events: unknown[], base: number, header: Header, inherited: number): { checkpoint: unknown };
  getProjectionsFromCache(header: Header, keys?: string[] | ReadonlySet<string>, options?: { acceptLowerFormatVersion: boolean }): ProjectionSnapshot | undefined;
  summaryKeys(): ReadonlySet<string>;
}
interface ReadonlySessionData {
  header: Header;
  inheritedEventCount: number;
  persistedEventCount: number;
  getStates(): { states: Record<string, unknown>; meta: Record<string, { stateVersion?: number; seq: number }> };
}
interface SessionDataService {
  open(id: string, options: { mode: 'read' }): Promise<ReadonlySessionData>;
  getStatesFromCache(header: Header, keys?: string[]): unknown;
}
interface ProjectionCache {
  cachedSnapshot(header: JsonObject, keys?: string[]): { values: Record<string, unknown> } | undefined;
  cachedPredecessorTitle?(header: JsonObject): { values: Record<string, unknown> } | undefined;
  requireTable(): { delete(id: string): Promise<void> };
  put(id: string, identity: JsonObject, rows: unknown): Promise<void>;
}
export interface HostContext {
  get?(name: string): unknown;
  waterfall?(event: string, request: { sessionId: string }, next: () => Promise<unknown[]>): Promise<unknown[]>;
  emit?(event: string, ...args: unknown[]): unknown;
  logger?: { warn(message: string): void; info?(message: string): void };
  [key: string]: unknown;
}
export interface HostPaths { home: string; sessionsRoot: string; root: string }
export interface AdapterOptions {
  /** Test seams do not relax the published runtime's platform/version gate. */
  version?: string;
  platform?: string;
  home?: string;
  lockExclusive?: (fd: number) => Promise<void>;
  lockNamed?: (filename: string) => Promise<Lease>;
  /** Test seam for the live Cordis module's diagnostic effect symbol. */
  effectSymbol?: symbol;
}
const importHost = (specifier: string): Promise<Record<string, unknown>> => import(specifier) as Promise<Record<string, unknown>>;
const LOG_FILE = /^session(?:\.v\d+)?\.jsonl(?:\.zstd)?$/;
const OWNED_FILE = /^(?:session(?:\.v\d+)?\.jsonl(?:\.zstd)?|session\.migration\.[A-Za-z0-9._-]+\.tmp|session(?:\.v\d+)?\.jsonl(?:\.zstd)?\.[a-fA-F0-9]+\.tmp|session\.lock)$/;

function service<T>(ctx: HostContext, name: string): T | undefined {
  const found = ctx.get?.(name);
  return (found === undefined ? ctx[name] : found) as T | undefined;
}
function code(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string' ? error.code : undefined;
}
function object(value: unknown): value is Record<string, unknown> { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function sessionKey(value: unknown): value is string { return typeof value === 'string' && value.length > 0 && value.length <= 512 && !value.includes('\0'); }
function headerId(value: unknown): value is Header {
  return object(value) && sessionKey(value.id)
    && typeof value.version === 'number' && Number.isFinite(value.version) && typeof value.createdAt === 'number' && Number.isFinite(value.createdAt)
    && (value.parentSession === undefined || sessionKey(value.parentSession))
    && (value.origin !== 'subagent' || typeof value.parentSession === 'string');
}
function encodeId(value: string): string {
  if (value === '.') return '~002E';
  if (value === '..') return '~002E~002E';
  return value.replace(/[^A-Za-z0-9._-]/g, (character) => `~${character.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`);
}
function cloneHeader(header: Header): JsonObject { return JSON.parse(JSON.stringify(header)) as JsonObject; }
/** Supported JSONL backends persist an omitted live delegation depth as zero. */
function sameSessionHeader(live: JsonObject, persisted: JsonObject): boolean {
  return isDeepStrictEqual({ ...live, delegationDepth: live.delegationDepth === undefined ? 0 : live.delegationDepth },
    { ...persisted, delegationDepth: persisted.delegationDepth === undefined ? 0 : persisted.delegationDepth });
}
/** Resolve primitives from the live installation: stock profiles do not auto-install peers. */
export function getNativeLockExclusive(ctx: HostContext): (fd: number) => Promise<void> {
  let implementation: Promise<(fd: number) => Promise<void>> | undefined;
  return async (fd) => {
    implementation ??= (async () => {
      const profile = service<{ installAnchor?: unknown }>(ctx, 'profileContext');
      if (typeof profile?.installAnchor !== 'string' || !isAbsolute(profile.installAnchor)) throw new ArchiveError('unsupported-host', 'The live DSH installation could not be resolved.');
      const filename = createRequire(profile.installAnchor).resolve('@deepseek-ai/node-addon-system/flock');
      const module = await importHost(pathToFileURL(filename).href);
      if (typeof module.tryLockExclusive !== 'function') throw new ArchiveError('unsupported-host', 'The native DSH write-lock capability is unavailable.');
      return module.tryLockExclusive as (descriptor: number) => Promise<void>;
    })();
    const pending = implementation;
    let lock: (descriptor: number) => Promise<void>;
    try { lock = await pending; }
    catch (error) { if (implementation === pending) implementation = undefined; throw error; }
    await lock(fd);
  };
}
type WindowsHandle = number | bigint;
interface WindowsSemaphoreApi {
  createSemaphore(attributes: null, initial: number, maximum: number, name: string): WindowsHandle;
  wait(handle: WindowsHandle, milliseconds: number): number;
  release(handle: WindowsHandle, count: number, previous: null): number;
  close(handle: WindowsHandle): number;
  lastError(): number;
  driveType(root: string): number;
}
/** Matches the running JSONL backend's case-insensitive, per-login Windows kernel identity. */
export function windowsSessionLockName(filename: string): string {
  return `Local\\dsh-session-lock-${createHash('sha256').update(win32.resolve(filename).toLowerCase()).digest('hex')}`;
}
export function isLocalWindowsDriveType(kind: number): boolean { return kind === 2 || kind === 3 || kind === 6; }
/** Windows ownership uses kernel objects, with no open file handle to obstruct a rename. */
export function getNativeWindowsLock(ctx: HostContext): (filename: string) => Promise<Lease> {
  let implementation: Promise<WindowsSemaphoreApi> | undefined;
  return async (filename) => {
    assertLocalStoragePath(filename);
    implementation ??= (async () => {
      const profile = service<{ installAnchor?: unknown }>(ctx, 'profileContext');
      if (typeof profile?.installAnchor !== 'string' || !isAbsolute(profile.installAnchor)) throw new ArchiveError('unsupported-host', 'The live DSH installation could not be resolved.');
      const backendFile = createRequire(profile.installAnchor).resolve('@deepseek-ai/dsh-session-persistence-jsonl');
      const koffiFile = createRequire(backendFile).resolve('koffi');
      const module = await importHost(pathToFileURL(koffiFile).href);
      const koffi = module.default as { load(name: string): { func(convention: string, name: string, result: string, args: string[]): unknown } };
      const kernel = koffi.load('kernel32.dll');
      return {
        createSemaphore: kernel.func('__stdcall', 'CreateSemaphoreW', 'intptr', ['void*', 'int', 'int', 'str16']),
        wait: kernel.func('__stdcall', 'WaitForSingleObject', 'uint', ['intptr', 'uint']),
        release: kernel.func('__stdcall', 'ReleaseSemaphore', 'int', ['intptr', 'int', 'void*']),
        close: kernel.func('__stdcall', 'CloseHandle', 'int', ['intptr']),
        lastError: kernel.func('__stdcall', 'GetLastError', 'uint', []),
        driveType: kernel.func('__stdcall', 'GetDriveTypeW', 'uint', ['str16']),
      } as WindowsSemaphoreApi;
    })();
    const pending = implementation;
    let api: WindowsSemaphoreApi;
    try { api = await pending; }
    catch (error) { if (implementation === pending) implementation = undefined; throw error; }
    if (!isLocalWindowsDriveType(api.driveType(win32.parse(filename).root))) throw new ArchiveError('unsafe-path', 'Windows archive operations require a verified local writable drive.');
    const handle = api.createSemaphore(null, 1, 1, windowsSessionLockName(filename));
    if (handle === 0 || handle === 0n) throw Object.assign(new Error('The Windows kernel lock could not be created.'), { code: 'EIO', win32Code: api.lastError() });
    const acquired = api.wait(handle, 0);
    if (acquired !== 0) {
      const error = acquired === 258 ? { code: 'EBUSY' } : { code: 'EIO', win32Code: api.lastError() };
      api.close(handle);
      throw Object.assign(new Error('The Windows kernel lock is unavailable.'), error);
    }
    let released = false;
    return { release: async () => {
      if (released) return;
      released = true;
      const restored = api.release(handle, 1, null);
      const closed = api.close(handle);
      if (!restored || !closed) throw Object.assign(new Error('The Windows kernel lock could not be released.'), { code: 'EIO', win32Code: api.lastError() });
    } };
  };
}
async function nativeLockExclusive(fd: number): Promise<void> {
  const module = await importHost('@deepseek-ai/node-addon-system/flock');
  await (module.tryLockExclusive as (descriptor: number) => Promise<void>)(fd);
}

/** One Host owns recovery/restore/purge for a plugin store for its complete lifetime. */
export async function acquirePluginLease(root: string, lockExclusive: (fd: number) => Promise<void> = nativeLockExclusive, options: { platform?: string; lockNamed?: (filename: string) => Promise<Lease> } = {}): Promise<Lease> {
  assertLocalStoragePath(root);
  await mkdir(root, { recursive: true, mode: 0o700 });
  const entry = await lstat(root);
  if (!entry.isDirectory() || entry.isSymbolicLink()) throw new ArchiveError('unsafe-path', 'The plugin data root is not a plain directory.');
  await assertCanonicalStoragePath(root);
  const filename = join(root, '.lock');
  if ((options.platform ?? process.platform) === 'win32') {
    if (!options.lockNamed) throw new ArchiveError('unsupported-host', 'The native Windows write-lock capability is unavailable.');
    try { return await options.lockNamed(filename); }
    catch (error) { if (code(error) === 'EBUSY') throw new ArchiveError('store-busy', 'Another DSH process owns this archive-delete store. Close that instance before enabling mutations here.'); throw error; }
  }
  const handle = await open(filename, constants.O_CREAT | constants.O_RDWR | constants.O_NOFOLLOW, 0o600);
  try {
    await lockExclusive(handle.fd);
    const held = await handle.stat({ bigint: true });
    const current = await lstat(filename, { bigint: true });
    if (!current.isFile() || current.isSymbolicLink() || held.dev !== current.dev || held.ino !== current.ino) throw new ArchiveError('unsafe-lock', 'The plugin-store lock identity changed.');
    let released = false;
    return { release: async () => { if (!released) { released = true; await handle.close(); } } };
  } catch (error) {
    await handle.close();
    if (code(error) === 'EAGAIN' || code(error) === 'EWOULDBLOCK') throw new ArchiveError('store-busy', 'Another DSH process owns this archive-delete store. Close that instance before enabling mutations here.');
    throw error;
  }
}
function titleOf(snapshot: ProjectionSnapshot | undefined, header: Header): string {
  const title = snapshot?.values.title;
  if (typeof title === 'string' && title.trim()) return title;
  if (object(title) && typeof title.title === 'string' && title.title.trim()) return title.title;
  return header.id;
}
function normalizeActivity(value: unknown): Activity {
  if (!object(value) || typeof value.kind !== 'string') return { kind: 'unknown', label: 'Unrecognized activity provider response' };
  const labels: string[] = [];
  for (const key of ['label', 'title', 'name']) if (typeof value[key] === 'string') labels.push(value[key]);
  if (Array.isArray(value.items)) for (const item of value.items) if (object(item) && typeof item.label === 'string') labels.push(item.label);
  return { kind: value.kind, label: labels.join(', ') || value.kind };
}

export async function resolveDshHomePath(ctx: HostContext, homeOverride?: string): Promise<string> {
  let home: string;
  if (homeOverride !== undefined) home = resolve(homeOverride);
  else if (typeof service(ctx, 'dshHomePath') === 'function') home = resolve((service(ctx, 'dshHomePath') as () => string)());
  else {
    const homeModule = await importHost('@deepseek-ai/dsh-home-paths');
    home = resolve((homeModule.resolveDshHome as () => string)());
  }
  assertLocalStoragePath(home);
  return home;
}

export async function getHostPaths(ctx: HostContext, homeOverride?: string): Promise<HostPaths> {
  const home = await resolveDshHomePath(ctx, homeOverride);
  const persistence = service<Persistence>(ctx, 'sessionPersistence');
  const sessionsRoot = persistence && typeof persistence.root === 'string' && isAbsolute(persistence.root)
    ? resolve(persistence.root) : join(home, 'sessions');
  const root = join(home, 'archive-delete');
  for (const path of [sessionsRoot, root]) assertLocalStoragePath(path);
  return { home, sessionsRoot, root };
}

/** Storage views read only metadata already held by the host; no provider is opened. */
function storageService(ctx: HostContext, name: string): unknown {
  try { return service(ctx, name); } catch { return undefined; }
}
function storagePath(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.includes('\0') || !isAbsolute(value)) return undefined;
  try { assertLocalStoragePath(value); return resolve(value); } catch { return undefined; }
}
// DSH 0.4 exposes a main directory to the UI, but every resource belongs to the project.
function projectDirectories(registry: Record<string, unknown>, record: Record<string, unknown>): unknown[] {
  if (!('defaultEnvironmentId' in record)) return [record.path];
  const store = registry.environments;
  const id = record.defaultEnvironmentId;
  if (typeof id !== 'string' || !id || !object(store) || typeof store.get !== 'function' || typeof store.mainDirectory !== 'function') return [];
  const env: unknown = store.get(id);
  if (!object(env) || env.id !== id || !Array.isArray(env.resources) || !env.resources.length) return [];
  const paths = env.resources.map((item: unknown) => object(item) && item.kind === 'dir' ? item.path : undefined);
  if (paths[0] !== store.mainDirectory(id) || paths.some(path => !storagePath(path))) return [];
  return paths;
}
function registeredStorageWorkspace(ctx: HostContext, id: string): { id: string; title: string; paths: unknown[] } | undefined {
  const registry = storageService(ctx, 'workspaceRegistry');
  if (!object(registry) || typeof registry.requireState !== 'function' || !(registry.entities instanceof Map)) return undefined;
  try {
    const state: unknown = registry.requireState();
    if (!object(state) || !Array.isArray(state.workspaceIds) || !state.workspaceIds.includes(id)) return undefined;
    const entity: unknown = registry.entities.get(id);
    if (!object(entity) || !object(entity.record)) return undefined;
    const record = entity.record;
    const paths = projectDirectories(registry, record);
    const title = typeof record.title === 'string' && record.title.trim() ? record.title
      : typeof paths[0] === 'string' ? basename(paths[0]) || 'Workspace' : 'Workspace';
    return { id, title, paths };
  } catch { return undefined; }
}
/** Cheap registry-only enumeration. Paths never cross the API boundary. */
export function getStorageWorkspaces(ctx: HostContext): StorageWorkspace[] {
  const registry = storageService(ctx, 'workspaceRegistry');
  if (!object(registry) || typeof registry.requireState !== 'function') return [];
  try {
    const state: unknown = registry.requireState();
    if (!object(state) || !Array.isArray(state.workspaceIds)) return [];
    return [...new Set(state.workspaceIds)].flatMap((id: unknown) => {
      if (typeof id !== 'string' || !id || id.length > 512 || id.includes('\0')) return [];
      const entry = registeredStorageWorkspace(ctx, id);
      return entry ? [{ id, title: entry.title, ...(entry.paths.length > 1 ? { mainDirectoryOnly: true } : {}) }] : [];
    });
  } catch { return []; }
}
/** Resolve current storage owners, including configured roots outside DSH_HOME. */
export async function getStorageSources(ctx: HostContext, workspaceId?: string): Promise<UsageRoot[]> {
  const profile = storageService(ctx, 'profileContext');
  let version = 'unknown';
  if (object(profile) && typeof profile.installAnchor === 'string' && isAbsolute(profile.installAnchor)) {
    try {
      const manifest: unknown = JSON.parse(await readFile(profile.installAnchor, 'utf8'));
      if (object(manifest) && manifest.name === '@deepseek-ai/dsh' && typeof manifest.version === 'string') version = manifest.version;
    } catch { /* Unknown layouts are not an invitation to guess storage roots. */ }
  }
  if (!isSupportedDshVersion(version)) throw new ArchiveError('unsupported-host', `Storage inspection requires DSH ${SUPPORTED_DSH_VERSION_LABEL}; the current runtime is ${version}.`);
  let home: string | undefined;
  const homeResolver = storageService(ctx, 'dshHomePath');
  if (typeof homeResolver === 'function') { try { home = storagePath(homeResolver()); } catch { /* Report unavailable below. */ } }
  const persistence = storageService(ctx, 'sessionPersistence');
  const attachments = storageService(ctx, 'attachments');
  const spill = storageService(ctx, 'spillStore');
  const query = storageService(ctx, 'sessionQuery');
  const storage = storageService(ctx, 'storage');
  let settings: unknown;
  try {
    if (object(storage) && object(storage.backend) && typeof storage.backend.get === 'function') settings = storage.backend.get('json');
  } catch { /* A missing backend stays unknown; do not initialize one. */ }
  const property = (owner: unknown, key: string): string | undefined => object(owner) ? storagePath(owner[key]) : undefined;
  const pluginRoot = home ? join(home, 'archive-delete') : undefined;
  const queryPath = object(query) && object(query.config) ? query.config.path : undefined;
  const root = (id: string, path: string | undefined, unavailableReason = 'root-unresolved'): UsageRoot =>
    ({ id, kind: id, readOnly: true, ...(path ? { path } : { unavailableReason }) });
  const roots: UsageRoot[] = [
    root('sessions', property(persistence, 'root')),
    ...['trash', 'staging', 'operations', 'receipts'].map(id => root(id, pluginRoot ? join(pluginRoot, id) : undefined)),
    root('attachments', property(attachments, 'root')),
    root('attachment-cache', property(attachments, 'cacheRoot')),
    root('cache', home ? join(home, 'cache') : undefined),
    root('settings', property(settings, 'root')),
    root('profiles', home ? join(home, 'profiles') : undefined),
    root('spill', property(spill, 'root')),
    { ...root('search', storagePath(queryPath), queryPath === ':memory:' ? 'in-memory' : 'root-unresolved'), file: true, sqliteSidecars: true },
    root('other', home),
  ];
  // Match physical containment as well as configured spellings. On POSIX a
  // plain directory can live below an aliased ancestor (for example /var).
  // Keep the configured roots unchanged so the scanner still rejects leaf links.
  const observedPaths = new Map<string, Promise<string>>();
  const observedPath = (path: string): Promise<string> => {
    let observed = observedPaths.get(path);
    if (!observed) { observed = realpath(path).catch(() => path); observedPaths.set(path, observed); }
    return observed;
  };
  const sourcePaths = (item: UsageRoot): string[] => item.path
    ? [item.path, ...(item.sqliteSidecars ? SQLITE_SIDECAR_SUFFIXES.map(suffix => `${item.path}${suffix}`) : [])] : [];
  const configuredPaths = roots.flatMap(sourcePaths);
  const assignExclusions = async (projects: string[]): Promise<void> => {
    const candidates = [...new Set([...configuredPaths, ...projects])];
    const physical = new Map(await Promise.all(candidates.map(async path => [path, await observedPath(path)] as const)));
    for (const item of roots) if (item.path && !item.file) {
      const canonicalRoot = physical.get(item.path)!;
      const descendants = candidates.flatMap(path => {
        const locations: string[] = [];
        if (isWithin(item.path!, path)) locations.push(join(canonicalRoot, relative(item.path!, path)));
        const canonical = physical.get(path)!;
        if (isWithin(canonicalRoot, canonical)) locations.push(canonical);
        return locations;
      });
      const excludes = [...new Set(descendants)].filter(path => !descendants.some(parent => parent !== path && isWithin(parent, path)));
      if (excludes.length) item.excludePaths = excludes;
      else delete item.excludePaths;
    }
  };
  const internalPaths = [pluginRoot, ...roots.filter(item => item.id !== 'other').flatMap(sourcePaths)]
    .filter((path): path is string => path !== undefined);
  const withPhysicalPaths = async (paths: string[]) => {
    const physical = await Promise.all(paths.map(observedPath));
    return [...new Set([...paths, ...physical])];
  };
  const [internalRoots, hostHomes, userHomes] = await Promise.all([
    withPhysicalPaths(internalPaths), withPhysicalPaths(home ? [home] : []), withPhysicalPaths([resolve(homedir())]),
  ]);
  const protectedWorkspace = (path: string) => samePath(path, parse(path).root)
    || userHomes.some(user => samePath(path, user) || isWithin(path, user))
    || hostHomes.some(host => samePath(path, host))
    || internalRoots.some(boundary => samePath(path, boundary) || isWithin(boundary, path));
  if (workspaceId === undefined) {
    // Registered project folders require an explicit workspace scan even when
    // they live below DSH_HOME. Metadata enumeration does not read the project.
    const projectCandidates = getStorageWorkspaces(ctx).flatMap(workspace => {
      const paths = registeredStorageWorkspace(ctx, workspace.id)?.paths;
      if (!paths?.length) throw new ArchiveError('unsafe-workspace', 'A workspace environment could not be resolved.');
      return paths.flatMap(value => {
        const path = storagePath(value);
        return path && !protectedWorkspace(path) ? [path] : [];
      });
    });
    const projects = (await Promise.all(projectCandidates.map(async path => {
      return protectedWorkspace(await observedPath(path)) ? [] : [path];
    }))).flat();
    await assignExclusions(projects);
    return roots;
  }
  if (!workspaceId || workspaceId.length > 512 || workspaceId.includes('\0')) throw new ArchiveError('invalid-request', 'A registered workspace ID is required.');
  const selected = registeredStorageWorkspace(ctx, workspaceId);
  if (!selected) throw new ArchiveError('workspace-not-found', 'The selected workspace is no longer registered.');
  const selectedPath = storagePath(selected.paths[0]);
  if (!selectedPath) throw new ArchiveError('unsafe-workspace', 'The selected workspace does not have a safe absolute path.');
  if (protectedWorkspace(selectedPath))
    throw new ArchiveError('unsafe-workspace', 'Select a project directory outside protected host storage.');
  try {
    const entry = await lstat(selectedPath);
    if (entry.isSymbolicLink() || !entry.isDirectory()) throw new ArchiveError('unsafe-workspace', 'The selected workspace must be a plain project directory.');
    const canonical = await realpath(selectedPath);
    await assertCanonicalStoragePath(selectedPath, canonical);
    if (!samePath(selectedPath, canonical)) throw new ArchiveError('unsafe-workspace', 'The selected workspace path redirects through a symbolic link.');
  } catch (error) {
    // A missing project is reported as missing by the scanner, never created.
    if (code(error) !== 'ENOENT') throw error;
  }
  const current = registeredStorageWorkspace(ctx, workspaceId);
  if (!current || current.paths[0] !== selected.paths[0]) throw new ArchiveError('workspace-changed', 'The selected workspace changed. Select it again and rescan.');
  const exclusions = [...internalRoots, ...hostHomes].filter(path => isWithin(selectedPath, path));
  const excludePaths = [...new Set(exclusions)].filter(path => !exclusions.some(parent => parent !== path && isWithin(parent, path)));
  return [{ id: 'workspace', kind: 'workspace', label: selected.title, path: selectedPath, readOnly: true,
    ...(excludePaths.length ? { excludePaths } : {}) }];
}

/** Create the sole layer allowed to inspect DSH internals. It never installs or replaces services. */
export async function createDshAdapter(ctx: HostContext, options: AdapterOptions = {}): Promise<DshAdapter> {
  let version = options.version;
  if (version === undefined) {
    const profile = service<{ installAnchor?: unknown }>(ctx, 'profileContext');
    version = 'unknown';
    if (typeof profile?.installAnchor === 'string' && isAbsolute(profile.installAnchor)) {
      const manifest: unknown = JSON.parse(await readFile(profile.installAnchor, 'utf8'));
      if (object(manifest) && manifest.name === '@deepseek-ai/dsh' && typeof manifest.version === 'string') version = manifest.version;
    }
  }
  const paths = await getHostPaths(ctx, options.home);
  const lockExclusive = options.lockExclusive ?? getNativeLockExclusive(ctx);
  return new NativeAdapter(ctx, paths, version, options.platform ?? process.platform, lockExclusive, options.lockNamed ?? getNativeWindowsLock(ctx), options.effectSymbol);
}

class NativeAdapter implements DshAdapter {
  private issues: DataIssue[] = [];
  private readonly releaseWarnings = new Set<IdleReleaseRefusal>();
  private readonly persistence: Persistence | undefined;
  private readonly registry: Registry | undefined;
  private readonly sessions: Sessions | undefined;
  private readonly cache: ProjectionCache | undefined;
  private readonly projections: Projections | undefined;
  private readonly sessionData: SessionDataService | undefined;
  private readonly layout: 'classic' | 'split' | 'environment';
  private get splitStore(): boolean { return this.layout !== 'classic'; }
  constructor(private readonly ctx: HostContext, private readonly paths: HostPaths,
    private readonly version: string, private readonly platform: string,
    private readonly lockExclusive: (fd: number) => Promise<void>,
    private readonly lockNamed: (filename: string) => Promise<Lease>, private readonly effectSymbol?: symbol) {
    this.persistence = service(ctx, 'sessionPersistence');
    this.registry = service(ctx, 'workspaceRegistry');
    this.sessions = service(ctx, 'sessions');
    this.cache = service(ctx, 'sessionProjectionCache');
    this.projections = service(ctx, 'sessionProjections');
    // Only exact versions admitted by capabilities() can use these service contracts.
    this.layout = version.startsWith('0.2.') ? 'classic' : version.startsWith('0.3.') ? 'split' : 'environment';
    this.sessionData = this.splitStore ? service(ctx, 'sessionData') : undefined;
  }
  private async officialBackend(): Promise<boolean> {
    if (!this.persistence || typeof this.persistence.root !== 'string' || !isAbsolute(this.persistence.root)) return false;
    if (!this.splitStore) return this.persistence.name === 'session-persistence-jsonl';
    // Since 0.3, the backend no longer labels service instances. Verify the class from this host's installation.
    const profile = service<{ installAnchor?: unknown }>(this.ctx, 'profileContext');
    if (typeof profile?.installAnchor !== 'string' || !isAbsolute(profile.installAnchor)) return false;
    try {
      const file = createRequire(profile.installAnchor).resolve('@deepseek-ai/dsh-session-persistence-jsonl');
      const { JsonlSessionPersistence } = await importHost(pathToFileURL(file).href);
      return typeof JsonlSessionPersistence === 'function' && this.persistence instanceof JsonlSessionPersistence;
    } catch { return false; }
  }
  private canUpdateRegistry(): boolean {
    const registry = this.registry;
    if (!registry || !(registry.headers instanceof Map) || !(registry.entities instanceof Map)
      || typeof registry.requireState !== 'function' || typeof registry.requireTable !== 'function'
      || typeof registry.enqueueOperation !== 'function' || typeof registry.setState !== 'function'
      || typeof registry[this.splitStore ? 'indexHeaders' : 'indexHeader'] !== 'function') return false;
    if (this.layout === 'environment') return typeof registry.environments?.get === 'function'
      && typeof registry.environments.mainDirectory === 'function';
    return registry.sessionPaths instanceof Map && registry.missingSessionPaths instanceof Set && registry.invalidSessionPaths instanceof Map;
  }
  private canRestoreProjections(): boolean {
    if (!this.cache || typeof this.cache.requireTable !== 'function' || typeof this.cache.put !== 'function'
      || !this.projections || typeof this.persistence?.open !== 'function') return false;
    if (!this.splitStore) return typeof this.cache.cachedSnapshot === 'function' && typeof this.projections.restore === 'function';
    return typeof this.sessionData?.open === 'function' && typeof this.sessionData.getStatesFromCache === 'function'
      && typeof this.projections.getProjectionsFromCache === 'function' && typeof this.projections.summaryKeys === 'function';
  }
  private cached(header: Header, titleOnly = false): ProjectionSnapshot | undefined {
    if (this.splitStore) {
      return titleOnly ? this.projections!.getProjectionsFromCache(header, ['title'], { acceptLowerFormatVersion: true })
        : this.projections!.getProjectionsFromCache(header, this.projections!.summaryKeys());
    }
    return titleOnly ? this.cache!.cachedSnapshot(header, ['title']) ?? this.cache!.cachedPredecessorTitle?.(header)
      : this.cache!.cachedSnapshot(header);
  }
  async capabilities(): Promise<SupportStatus> {
    let reason: string | undefined; let reasonCode: string | undefined;
    const unavailable = (code: string, message: string) => { reasonCode = code; reason = message; };
    if (this.platform !== 'darwin' && this.platform !== 'win32') unavailable('host-platform', 'Only macOS and Windows Desktop are supported in this release.');
    else if (!isSupportedDshVersion(this.version)) unavailable('host-version', `This plugin does not support DSH Desktop ${this.version}. Choose a compatible plugin version to keep your current desktop. Supported DSH versions are ${SUPPORTED_DSH_VERSION_LABEL}.`);
    else if (!await this.officialBackend()) unavailable('session-backend', 'The official JSONL session backend is required.');
    else if (!this.sessions || typeof this.sessions.get !== 'function' || !this.ctx.waterfall || !this.ctx.emit) unavailable('session-services', 'Session activity and lifecycle services are unavailable.');
    else if (!this.canUpdateRegistry()) unavailable('workspace-services', 'The DSH workspace adapter is incompatible.');
    else if (!this.canRestoreProjections()) unavailable('projection-services', 'The official projection-cache service is unavailable.');
    return { supported: reason === undefined, version: this.version, platform: this.platform, ...(reason ? { reason, reasonCode: reasonCode! } : {}) };
  }
  private async requireSupported(): Promise<void> {
    const support = await this.capabilities();
    if (!support.supported) throw new ArchiveError('unsupported-host', support.reason ?? 'Unsupported host');
  }
  listIssues(): readonly DataIssue[] { return this.issues; }
  private releaseUnavailable(reason: IdleReleaseRefusal, counts?: IdleReleaseCounts): false {
    if (!this.releaseWarnings.has(reason)) {
      this.releaseWarnings.add(reason);
      try { this.ctx.logger?.warn(`[archive-delete] Idle release unavailable: host=${this.version} reason=${reason}. ${IDLE_RELEASE_REFUSALS[reason]}${counts ? ` fibers=${counts.fibers} effects=${counts.effects} labelPrefixes=${counts.labelPrefixes}` : ''}`); }
      catch { /* Logging must not change a guarded cleanup decision. */ }
    }
    return false;
  }
  private async lifecycleSymbols(): Promise<NativeLifecycleSymbols | undefined> {
    if (this.effectSymbol) return { effect: this.effectSymbol };
    const profile = service<{ installAnchor?: unknown }>(this.ctx, 'profileContext');
    if (typeof profile?.installAnchor !== 'string' || !isAbsolute(profile.installAnchor)) return undefined;
    try {
      const filename = createRequire(profile.installAnchor).resolve('@deepseek-ai/cordis');
      const module = await importHost(pathToFileURL(filename).href);
      const symbols = module.symbols;
      if (!object(symbols) || typeof symbols.effect !== 'symbol') return undefined;
      return { effect: symbols.effect, ...(typeof symbols.original === 'symbol' ? { original: symbols.original } : {}) };
    } catch { return undefined; }
  }
  private async inspectReleaseRuntime(): Promise<RuntimeInspection> {
    const report = emptyIdleReleaseDiagnostics();
    const unavailable = (reason: IdleReleaseRefusal): RuntimeInspection => {
      probeCheck(report, reason, 'fail'); report.status = 'unavailable'; report.reasonCode = reason;
      return { kind: 'unavailable', reason, report };
    };
    const symbols = await this.lifecycleSymbols();
    const agents = service<AgentRegistry>(this.ctx, 'agents');
    const loop = service<Record<string, unknown>>(this.ctx, 'agentLoop');
    if (!symbols) return unavailable('lifecycle-symbols');
    probeCheck(report, 'lifecycle-symbols', 'pass');
    if (!agents || !['get', 'list', 'requireFactory'].every(key => typeof (agents as unknown as Record<string, unknown>)[key] === 'function'))
      return unavailable('agent-registry');
    const registryOwns = registryOwnershipMethod(agents);
    if (registryOwns === null) return unavailable('agent-registry');
    const usesScopeOwnership = registryOwns === undefined;
    probeCheck(report, 'agent-registry', 'pass');
    if (!loop) return unavailable('agent-loop');
    probeCheck(report, 'agent-loop', 'pass');
    if (typeof this.sessions?.flush !== 'function') return unavailable('session-flush');
    probeCheck(report, 'session-flush', 'pass');
    let factory: unknown;
    try { factory = agents.requireFactory().target; } catch { return unavailable('factory-unavailable'); }
    probeCheck(report, 'factory-unavailable', 'pass');
    const originalLoop = symbols.original ? (loop as Record<symbol, unknown>)[symbols.original] ?? loop : loop;
    if (!object(originalLoop) || !object(originalLoop.runtime) || !object(originalLoop.runtime.ctx)
      || !object(factory) || (this.splitStore ? originalLoop.factory !== factory : originalLoop !== factory))
      return unavailable('factory-identity');
    // The 0.4 factory takes a single discriminated start request. The registry
    // still owns creation, and this plugin only inspects the registered target.
    if (this.layout === 'environment' && typeof factory.start !== 'function') return unavailable('factory-identity');
    if (this.layout === 'split' && !['createAgent', 'resume', 'createFromData'].every(key => typeof factory[key] === 'function'))
      return unavailable('factory-identity');
    probeCheck(report, 'factory-identity', 'pass');
    const loopContext = originalLoop.runtime.ctx;
    const registry = loopContext.registry;
    if (!object(registry) || typeof registry.values !== 'function') return unavailable('lifecycle-registry');
    probeCheck(report, 'lifecycle-registry', 'pass');
    const fibers = new Set<LifecycleFiber>();
    const ancestors = (candidate: unknown) => {
      while (object(candidate) && !fibers.has(candidate)) {
        fibers.add(candidate); candidate = object(candidate.parent) ? candidate.parent.fiber : undefined;
      }
    };
    ancestors(this.ctx.fiber); ancestors(loopContext.fiber);
    try {
      for (const runtime of (registry.values as () => Iterable<unknown>).call(registry)) {
        if (!object(runtime) || !object(runtime.fibers) || typeof (runtime.fibers as Record<symbol, unknown>)[Symbol.iterator] !== 'function') return unavailable('runtime-fibers');
        for (const fiber of runtime.fibers as unknown as Iterable<unknown>) ancestors(fiber);
      }
    } catch { return unavailable('runtime-enumeration'); }
    probeCheck(report, 'runtime-fibers', 'pass'); probeCheck(report, 'runtime-enumeration', 'pass');
    report.counts.fibers = fibers.size;
    return { kind: 'verified', runtime: { symbols, agents, fibers, loopContext, usesScopeOwnership }, report };
  }
  /** Inspect live shapes and owner labels only: no flush, dispose, activity hook or file operation. */
  async probeIdleRelease(): Promise<IdleReleaseDiagnostics> {
    try { return await this.inspectIdleRelease(); }
    catch { return emptyIdleReleaseDiagnostics(); }
  }
  private async inspectIdleRelease(): Promise<IdleReleaseDiagnostics> {
    const inspected = await this.inspectReleaseRuntime();
    const { report } = inspected;
    if (inspected.kind === 'unavailable') return report;
    const fail = (reason: IdleReleaseRefusal) => {
      probeCheck(report, reason, 'fail'); report.status = 'unavailable'; report.reasonCode = reason; return report;
    };
    const { runtime } = inspected;
    const live = liveAgents(runtime.agents);
    if (!live) return fail('agent-inventory');
    probeCheck(report, 'agent-inventory', 'pass');
    const effects = ownerEffects(runtime);
    if (!effects) return fail('lifecycle-disposables');
    report.counts = effects.counts; probeCheck(report, 'lifecycle-disposables', 'pass');
    let loaded = 0;
    try {
      for (const agent of live) {
        const session = this.sessions?.get(agent.id);
        if (session === undefined) return fail('agent-state');
        loaded++; report.counts.loadedSessions = loaded;
        if (!object(agent.phase) || typeof agent.phase.kind !== 'string' || !object(agent.inbox) || typeof agent.inbox.hasPending !== 'boolean'
          || runtime.agents.get(agent.id) !== agent || agent.session !== session || !object(agent.session.header) || agent.session.header.id !== agent.id) return fail('agent-state');
        probeCheck(report, 'agent-state', 'pass');
        if (effects.byLabel.get(`agentLoop.lifecycle(${agent.id})`)?.length !== 1) return fail('lifecycle-owner-missing');
        probeCheck(report, 'lifecycle-owner-missing', 'pass');
      }
    } catch { return fail('agent-state'); }
    if (runtime.usesScopeOwnership) {
      const ownership = scopeOwnership(runtime, live, effects);
      if ('reason' in ownership) return fail(ownership.reason === 'ambiguous-lifecycle' ? 'lifecycle-owner-missing' : ownership.reason);
    }
    // A clean runtime cannot prove how an as-yet unloaded session is owned.
    report.status = loaded ? 'available' : 'unverified';
    return report;
  }
  /** Invoke the supported host's exact owner teardown after identity and activity checks. */
  async releaseIdle(group: SessionGroup): Promise<boolean> {
    await this.requireSupported();
    // An already cold group is not evidence that a prior host-shape failure recovered.
    if (group.members.every(member => this.sessions!.get(member.id) === undefined)) return true;
    const inspected = await this.inspectReleaseRuntime();
    if (inspected.kind === 'unavailable') return this.releaseUnavailable(inspected.reason);
    const { agents, usesScopeOwnership } = inspected.runtime;
    const rootArchived = () => {
      if (!this.registry!.archivedSessionIds.includes(group.sessionId)) throw new ArchiveError('not-archived', 'Only archived sessions can be released for trash.');
    };
    const inspectPlan = (): ReleaseInspection => {
      rootArchived();
      const plans: ReleasePlan[] = []; const ids = new Set(group.members.map(member => member.id));
      const live = liveAgents(agents);
      if (!live) return { kind: 'unavailable', reason: 'agent-inventory' };
      const registryOwns = registryOwnershipMethod(agents);
      if (registryOwns === null || (registryOwns === undefined) !== usesScopeOwnership)
        return { kind: 'unavailable', reason: 'agent-registry' };
      let effects: OwnerEffects | undefined;
      let owns: (child: LiveAgent, owner: LiveAgent) => boolean;
      if (registryOwns) {
        owns = (child, owner) => {
          const owned = registryOwns.call(agents, child.id, owner);
          if (typeof owned !== 'boolean') throw new ArchiveError('ambiguous-lineage', 'The host could not verify runtime ownership.');
          return owned;
        };
      } else {
        effects = ownerEffects(inspected.runtime);
        if (!effects) return { kind: 'unavailable', reason: 'lifecycle-disposables' };
        const ownership = scopeOwnership(inspected.runtime, live, effects);
        if ('reason' in ownership) {
          if (ownership.reason === 'ambiguous-lifecycle')
            throw new ArchiveError('ambiguous-lifecycle', 'Multiple host owners claim a live session lifecycle. Nothing was released.');
          return { kind: 'unavailable', reason: ownership.reason, counts: effects.counts };
        }
        owns = ownership.owns;
      }
      for (const member of group.members) {
        const session = this.sessions!.get(member.id); const agent = agents.get(member.id);
        if (session === undefined) {
          if (agent !== undefined) throw new ArchiveError('ambiguous-lifecycle', 'The host agent and session lifecycles disagree.');
          continue;
        }
        if (!agent || !object(agent.phase) || !object(agent.inbox)) return { kind: 'unavailable', reason: 'agent-state' };
        if (agent.session !== session || agent.id !== member.id || !sameSessionHeader(agent.session.header, member.header))
          throw new ArchiveError('source-changed', 'The loaded session identity changed. Review a new preview.');
        // The public status also calls maintenance idle. The actual phase and
        // durable inbox are both required before a teardown that cancels input.
        if (agent.status !== 'idle' || agent.phase.kind !== 'idle' || agent.inbox.hasPending !== false)
          throw new ArchiveError('active', 'A session has active maintenance or queued input. Nothing was released.');
        if (live.some(child => !ids.has(child.id) && owns(child, agent)))
          throw new ArchiveError('ambiguous-lineage', 'The host owns a child outside the confirmed session group.');
        effects ??= ownerEffects(inspected.runtime);
        if (!effects) return { kind: 'unavailable', reason: 'lifecycle-disposables' };
        const matches = effects.byLabel.get(`agentLoop.lifecycle(${member.id})`);
        if (!matches?.length) return { kind: 'unavailable', reason: 'lifecycle-owner-missing', counts: effects.counts };
        if (matches.length !== 1) throw new ArchiveError('ambiguous-lifecycle', 'Multiple host owners claim this session lifecycle. Nothing was released.');
        plans.push({ id: member.id, session, agent, dispose: matches[0]!.dispose });
      }
      // Claim children first; every native teardown is awaited before return.
      const ordered: ReleasePlan[] = [];
      while (plans.length) {
        const leaf = plans.findIndex(parent => !plans.some(child => child !== parent && owns(child.agent, parent.agent)));
        if (leaf < 0) throw new ArchiveError('ambiguous-lineage', 'The host runtime ownership graph is cyclic.');
        ordered.push(plans.splice(leaf, 1)[0]!);
      }
      return { kind: 'verified', plans: ordered };
    };
    const checkActivity = async () => {
      rootArchived();
      for (const member of group.members) {
        if ((await this.ctx.waterfall!('workspace/session-activity', { sessionId: member.id }, async () => [])).length)
          throw new ArchiveError('active', 'A session or related task is active. Nothing was released.');
      }
    };
    await checkActivity();
    const prepared = inspectPlan();
    if (prepared.kind === 'unavailable') return this.releaseUnavailable(prepared.reason, prepared.counts);
    for (const plan of prepared.plans) await this.sessions!.flush!(plan.session);
    await checkActivity();
    // No await between the final identity/idle checks and claiming every native
    // owner disposer. Each native teardown memoizes its own ordered settlement.
    const current = inspectPlan();
    if (current.kind === 'unavailable') {
      this.releaseUnavailable(current.reason, current.counts);
      throw new ArchiveError('source-changed', 'A session lifecycle changed while release was being prepared.');
    }
    if (current.plans.length !== prepared.plans.length || current.plans.some((plan, index) => plan.agent !== prepared.plans[index]!.agent
      || plan.session !== prepared.plans[index]!.session || plan.dispose !== prepared.plans[index]!.dispose))
      throw new ArchiveError('source-changed', 'A session lifecycle changed while release was being prepared.');
    const settlements = await Promise.allSettled(current.plans.map(plan => {
      try { return Promise.resolve(plan.dispose()); } catch (error) { return Promise.reject(error); }
    }));
    if (settlements.some(settlement => settlement.status === 'rejected') || group.members.some(member => this.sessions!.get(member.id) !== undefined || agents.get(member.id) !== undefined))
      throw new ArchiveError('release-failed', 'The host could not finish releasing this idle session. Its logs have not been moved.');
    this.releaseWarnings.clear();
    return true;
  }
  private async catalog(): Promise<SnapshotCatalog> {
    const candidates: unknown = await this.persistence!.list();
    if (!Array.isArray(candidates)) throw new ArchiveError('invalid-session', 'The host returned an invalid session inventory.');
    const ids = new Map<string, number>();
    const related = new Map<string, Set<string>>();
    for (const value of candidates) {
      const header = object(value) && object(value.header) ? value.header : undefined;
      if (typeof header?.id !== 'string' || !header.id) continue;
      ids.set(header.id, (ids.get(header.id) ?? 0) + 1);
      if (!related.has(header.id)) related.set(header.id, new Set());
      if (typeof header.parentSession === 'string' && header.parentSession) {
        if (!related.has(header.parentSession)) related.set(header.parentSession, new Set());
        related.get(header.id)!.add(header.parentSession); related.get(header.parentSession)!.add(header.id);
      }
    }
    const snapshots: Snapshot[] = []; const issues: DataIssue[] = []; const protectedIds = new Set<string>();
    let unidentified = false;
    for (const value of candidates) {
      const header = object(value) && object(value.header) ? value.header : undefined;
      const id = typeof header?.id === 'string' && header.id ? header.id : undefined;
      if (headerId(header) && ids.get(header.id) === 1) { snapshots.push(value as Snapshot); continue; }
      // A damaged record protects its whole known relationship component. If
      // identity/ancestry cannot be located, no archive mutation can prove isolation.
      if (id) protectedIds.add(id);
      else if (typeof header?.parentSession === 'string' && header.parentSession) protectedIds.add(header.parentSession);
      else unidentified = true;
      if (id && !sessionKey(id) && !sessionKey(header?.parentSession)) unidentified = true;
      if (header && ((header.parentSession !== undefined && !sessionKey(header.parentSession))
        || (header.origin === 'subagent' && typeof header.parentSession !== 'string'))) unidentified = true;
      issues.push({ scope: 'archive', ...(sessionKey(id) ? { id } : {}), code: 'invalid-session',
        message: 'A damaged or duplicated session was excluded. Related conversations remain protected until the host inventory is repaired.' });
    }
    const pending = [...protectedIds];
    for (let index = 0; index < pending.length; index++) for (const id of related.get(pending[index]!) ?? []) {
      if (!protectedIds.has(id)) { protectedIds.add(id); pending.push(id); }
    }
    return { snapshots, issues, protectedIds, unidentified };
  }
  async listArchived(): Promise<ArchivedSession[]> {
    await this.requireSupported();
    const catalog = await this.catalog(); const { snapshots } = catalog;
    this.issues = catalog.issues;
    const archived = new Set(this.registry!.archivedSessionIds);
    const records = this.registry!.requireState().workspaceIds.map((id) => this.registry!.requireTable().get(id)).filter((record): record is WorkspaceRecord => record !== undefined);
    const accounts = new Map<string, WorkspaceRecord>();
    for (const record of records) for (const id of record.sessionIds) if (!accounts.has(id)) accounts.set(id, record);
    const childrenByParent = this.childrenByParent(snapshots);
    return snapshots.filter(({ header }) => archived.has(header.id) && header.origin !== 'subagent' && header.origin !== 'side').map(({ header, sizeBytes }) => {
      const children = this.descendants(header.id, childrenByParent, false);
      const workspace = accounts.get(header.id);
      return { id: header.id, title: titleOf(this.cached(header, true), header), workspace: workspace?.title ?? workspace?.path ?? '',
        sizeBytes: (sizeBytes ?? 0) + children.reduce((sum, child) => sum + (child.sizeBytes ?? 0), 0), descendantCount: children.length };
    });
  }
  private childrenByParent(snapshots: Snapshot[]): Map<string, Snapshot[]> {
    const index = new Map<string, Snapshot[]>();
    for (const snapshot of snapshots) if (typeof snapshot.header.parentSession === 'string') {
      const children = index.get(snapshot.header.parentSession) ?? [];
      children.push(snapshot); index.set(snapshot.header.parentSession, children);
    }
    return index;
  }
  private descendants(id: string, index: Map<string, Snapshot[]>, strict = true): Snapshot[] {
    const visited = new Set([id]);
    const result: Snapshot[] = [];
    const pending = [...index.get(id) ?? []].reverse();
    while (pending.length) {
      const snapshot = pending.pop()!;
      // A fork's parent pointer is not ownership. Only visit explicit subagent branches.
      if (snapshot.header.origin !== 'subagent') continue;
      if (visited.has(snapshot.header.id)) {
        if (strict) throw new ArchiveError('ambiguous-lineage', 'Cyclic subagent ownership prevents safe cleanup.');
        continue;
      }
      visited.add(snapshot.header.id); result.push(snapshot);
      pending.push(...[...index.get(snapshot.header.id) ?? []].reverse());
    }
    return result;
  }
  async inspect(sessionId: string): Promise<SessionGroup> {
    const inspect = await this.preparePreviewInspection();
    return inspect(sessionId);
  }
  async preparePreviewInspection(): Promise<DshAdapter['inspect']> {
    await this.requireSupported();
    const { snapshots, protectedIds, unidentified } = await this.catalog();
    const byId = new Map(snapshots.map(snapshot => [snapshot.header.id, snapshot]));
    const children = this.childrenByParent(snapshots);
    return async sessionId => {
      if (unidentified || protectedIds.has(sessionId)) throw new ArchiveError('invalid-session', 'Damaged session identity or ancestry prevents safe cleanup of this group. Repair the host inventory before continuing.');
      const root = byId.get(sessionId);
      if (!root) throw new ArchiveError('session-missing', 'The session no longer exists.');
      if (root.header.origin === 'subagent') throw new ArchiveError('subagent-target', 'Move the parent conversation instead of an individual subagent.');
      if (root.header.origin === 'side') throw new ArchiveError('side-conversation', 'Side conversations are managed by their source session.');
      const selected = [root, ...this.descendants(sessionId, children)];
      const ids = new Set(selected.map(({ header }) => header.id));
      for (const snapshot of selected) {
        const ancestry = new Set<string>();
        let header: Header | undefined = snapshot.header;
        while (header) {
          if (ancestry.has(header.id)) throw new ArchiveError('ambiguous-lineage', 'Cyclic session ancestry prevents safe cleanup.');
          ancestry.add(header.id);
          header = typeof header.parentSession === 'string' ? byId.get(header.parentSession)?.header : undefined;
        }
      }
      for (const id of ids) for (const child of children.get(id) ?? []) {
        if (ids.has(child.header.id)) continue;
        const { origin, isSeeded } = child.header;
        // Rewinds have their own sidebar entry. Hidden side conversations still need the source.
        if (origin === 'side') throw new ArchiveError('side-conversation', 'This group includes a hidden side conversation that needs its source.');
        const fork = origin === undefined || (this.splitStore && origin === 'rewind');
        if (!fork || isSeeded !== true || child.formatStatus !== 'current')
          throw new ArchiveError('dependent-session', 'A legacy or ambiguous descendant may still depend on this conversation. Restore or migrate it before cleanup.');
      }
      const members: SessionMember[] = [];
      for (const snapshot of selected) members.push(await this.member(snapshot));
      return { sessionId, title: members[0]!.title, sessionsRoot: this.paths.sessionsRoot, members };
    };
  }
  private async member(snapshot: Snapshot): Promise<SessionMember> {
    const { header } = snapshot;
    const location = this.persistence!.locate(header);
    if (location?.kind !== 'jsonl' || !isAbsolute(location.path) || !LOG_FILE.test(basename(location.path))) throw new ArchiveError('unsupported-layout', 'The session artifact cannot be located safely.');
    const directory = dirname(location.path);
    await this.validateDirectory(directory, header.id);
    const filenames = (await readdir(directory)).sort();
    const fingerprint: string[] = [];
    let sizeBytes = 0;
    for (const filename of filenames) {
      const file = await lstat(join(directory, filename), { bigint: true });
      if (!file.isFile() || file.isSymbolicLink() || !OWNED_FILE.test(filename)) throw new ArchiveError('unknown-artifact', 'Unexpected files prevent safe cleanup.');
      if (filename === 'session.lock') continue;
      sizeBytes += Number(file.size);
      fingerprint.push(`${filename}:${file.dev}:${file.ino}:${file.size}:${file.mtimeNs}`);
    }
    if (!filenames.some((filename) => LOG_FILE.test(filename))) throw new ArchiveError('session-missing', 'No session log remains.');
    const revision = createHash('sha256').update(JSON.stringify(header)).update('\0').update(fingerprint.join('\n')).digest('hex');
    const state = this.registry!.requireState();
    const accounts = state.workspaceIds.map((id) => ({ id, record: this.registry!.requireTable().get(id) })).filter(({ record }) => record?.sessionIds.includes(header.id));
    if (accounts.length > 1) throw new ArchiveError('ambiguous-workspace', 'A session is registered in multiple workspaces.');
    const account = accounts[0];
    const activity = (await this.ctx.waterfall!('workspace/session-activity', { sessionId: header.id }, async () => [])).map(normalizeActivity);
    return { id: header.id, title: titleOf(this.cached(header, true), header), directory, revision, header: cloneHeader(header),
      ...(account?.record ? { workspaceId: account.id, ...(account.record.path ? { workspacePath: account.record.path } : {}), accountIndex: account.record.sessionIds.indexOf(header.id) } : {}),
      archived: state.archivedSessionIds.includes(header.id), pinned: state.pinnedSessionIds.includes(header.id),
      loaded: this.sessions!.get(header.id) !== undefined, activity, sizeBytes };
  }
  private async validateDirectory(directory: string, sessionId: string): Promise<void> {
    const root = resolve(this.paths.sessionsRoot);
    assertLocalStoragePath(directory);
    const rel = relative(root, resolve(directory));
    const segments = rel.split(sep);
    if (!rel || rel.startsWith(`..${sep}`) || rel === '..' || isAbsolute(rel) || segments.length !== 2 || basename(directory) !== encodeId(sessionId)) throw new ArchiveError('unsafe-path', 'Session storage ownership could not be verified.');
    const project = dirname(directory);
    for (const path of [root, project, directory]) {
      const entry = await lstat(path);
      if (!entry.isDirectory() || entry.isSymbolicLink()) throw new ArchiveError('unsafe-path', 'Symbolic links or non-directory session paths are not supported.');
    }
    const canonicalRoot = await realpath(root);
    const canonicalDirectory = await realpath(directory);
    assertLocalStoragePath(canonicalRoot); assertLocalStoragePath(canonicalDirectory);
    await assertCanonicalStoragePath(root, canonicalRoot); await assertCanonicalStoragePath(directory, canonicalDirectory);
    if (!samePath(canonicalDirectory, join(canonicalRoot, rel))) throw new ArchiveError('unsafe-path', 'Session path changed during inspection.');
  }
  async acquire(group: SessionGroup): Promise<LeaseResult> {
    await this.requireSupported();
    for (const member of group.members) await this.validateDirectory(member.directory, member.id);
    return this.acquireLocated(group, group.members.map((member) => member.directory));
  }
  /** Trusted storage supplies validated source/staging/trash locations, never browser paths. */
  async acquireLocated(group: SessionGroup, directories: (string | undefined)[]): Promise<LeaseResult> {
    await this.requireSupported();
    if (directories.length !== group.members.length || new Set(directories.filter((directory) => directory !== undefined)).size !== directories.filter((directory) => directory !== undefined).length) throw new ArchiveError('unsafe-path', 'The recovery locations do not match this session group.');
    const loaded = new Set(group.members.filter(({ id }) => this.sessions!.get(id) !== undefined).map(({ id }) => id));
    if (this.platform === 'win32') return this.acquireWindowsLocated(group, directories, loaded);
    const handles: Awaited<ReturnType<typeof open>>[] = [];
    try {
      const targets = group.members.map((member, index) => ({ member, directory: directories[index] })).sort((a, b) => a.member.id.localeCompare(b.member.id));
      for (const { member, directory } of targets) {
        assertLocalStoragePath(member.directory);
        if (directory !== undefined) assertLocalStoragePath(directory);
        const activity = await this.ctx.waterfall!('workspace/session-activity', { sessionId: member.id }, async () => []);
        if (activity.length) { await Promise.allSettled(handles.map((handle) => handle.close())); return { kind: 'busy', message: 'A session or related task is active.' }; }
        // Loaded writers belong to this process. Probe every cold member before accepting a pending group.
        if (loaded.has(member.id) || directory === undefined) continue;
        const entry = await lstat(directory);
        if (!isAbsolute(directory) || !entry.isDirectory() || entry.isSymbolicLink()) throw new ArchiveError('unsafe-path', 'A recovery location is not a plain canonical directory.');
        const filename = join(directory, 'session.lock');
        const handle = await open(filename, constants.O_CREAT | constants.O_RDWR | constants.O_NOFOLLOW, 0o600);
        handles.push(handle);
        await this.lockExclusive(handle.fd);
        const held = await handle.stat({ bigint: true });
        const current = await lstat(filename, { bigint: true });
        if (!current.isFile() || current.isSymbolicLink() || held.dev !== current.dev || held.ino !== current.ino) throw new ArchiveError('unsafe-lock', 'The session write-lock identity changed.');
      }
      if (loaded.size) { await Promise.allSettled(handles.map((handle) => handle.close())); return { kind: 'loaded', message: 'An idle session is still held by this DSH process.' }; }
      let released = false;
      return { kind: 'acquired', lease: { release: async () => {
        if (released) return;
        released = true;
        const settled = await Promise.allSettled(handles.map((handle) => handle.close()));
        const failure = settled.find((result) => result.status === 'rejected');
        if (failure?.status === 'rejected') throw failure.reason;
      } } };
    } catch (error) {
      await Promise.allSettled(handles.map((handle) => handle.close()));
      if (code(error) === 'EAGAIN' || code(error) === 'EWOULDBLOCK') return { kind: 'busy', message: 'Another process holds the session write lock.' };
      throw error;
    }
  }
  private async acquireWindowsLocated(group: SessionGroup, directories: (string | undefined)[], loaded: Set<string>): Promise<LeaseResult> {
    const leases: Lease[] = [];
    const release = async () => {
      const results = await Promise.allSettled(leases.map((lease) => lease.release()));
      const failure = results.find((result) => result.status === 'rejected');
      if (failure?.status === 'rejected') throw failure.reason;
    };
    try {
      const targets = group.members.map((member, index) => ({ member, directory: directories[index] })).sort((a, b) => a.member.id.localeCompare(b.member.id));
      const heldNames = new Set<string>();
      for (const { member, directory } of targets) {
        assertLocalStoragePath(member.directory);
        if (directory !== undefined) assertLocalStoragePath(directory);
        const activity = await this.ctx.waterfall!('workspace/session-activity', { sessionId: member.id }, async () => []);
        if (activity.length) { await release(); return { kind: 'busy', message: 'A session or related task is active.' }; }
        if (loaded.has(member.id)) continue;
        if (directory !== undefined) {
          const entry = await lstat(directory);
          if (!isAbsolute(directory) || !entry.isDirectory() || entry.isSymbolicLink()) throw new ArchiveError('unsafe-path', 'A recovery location is not a plain directory.');
          await assertCanonicalStoragePath(directory);
        }
        // Keep the host's exact semaphore naming scheme. Reject aliases rather
        // than changing the key and accidentally using a lock the host ignores.
        for (const candidate of [member.directory, dirname(member.directory)]) {
          try { await assertCanonicalStoragePath(candidate); }
          catch (error) { if (code(error) !== 'ENOENT') throw error; }
        }
        // Windows locks name paths rather than inodes: reserve the original destination
        // throughout restore/rollback as well as the currently located artifact.
        for (const path of [member.directory, directory]) {
          if (path === undefined) continue;
          const filename = join(path, 'session.lock'); const name = windowsSessionLockName(filename);
          if (heldNames.has(name)) continue;
          leases.push(await this.lockNamed(filename)); heldNames.add(name);
        }
      }
      if (loaded.size) { await release(); return { kind: 'loaded', message: 'An idle session is still held by this DSH process.' }; }
      let released = false;
      return { kind: 'acquired', lease: { release: async () => { if (!released) { released = true; await release(); } } } };
    } catch (error) {
      await release().catch(() => {});
      if (code(error) === 'EBUSY') return { kind: 'busy', message: 'Another process holds the session write lock.' };
      throw error;
    }
  }
  private async restoreProjections(member: SessionMember): Promise<void> {
    if (this.splitStore) {
      const data = await this.sessionData!.open(member.id, { mode: 'read' });
      if (!sameSessionHeader(data.header, member.header)) throw new ArchiveError('restore-identity', 'Restored session identity changed before projection recovery.');
      if (!Number.isSafeInteger(data.persistedEventCount) || data.persistedEventCount < 0)
        throw new ArchiveError('restore-identity', 'The host could not verify the stored event count.');
      const { states, meta } = data.getStates();
      const rows: Record<string, unknown> = Object.create(null);
      for (const [key, state] of Object.entries(meta)) {
        // Read mode can append synthetic turn closers in memory. Never cache past the durable log.
        if (state.stateVersion === undefined || !Number.isSafeInteger(state.seq) || state.seq < -1 || state.seq >= data.persistedEventCount) continue;
        rows[key] = { ver: state.stateVersion, seq: state.seq, val: structuredClone(states[key]) };
      }
      await this.saveProjections(data.header, data.inheritedEventCount, rows);
      return;
    }
    const reader = await this.persistence!.open(member.id, 'read');
    try {
      if (!sameSessionHeader(reader.header, member.header)) throw new ArchiveError('restore-identity', 'Restored session identity changed before projection recovery.');
      const { events } = await reader.read();
      const restored = this.projections!.restore({}, events, 0, reader.header, reader.inheritedEventCount);
      await this.saveProjections(reader.header, reader.inheritedEventCount, restored.checkpoint);
    } finally { await reader.close(); }
  }
  private saveProjections(header: Header, inheritedEventCount: number, rows: unknown): Promise<void> {
    return this.cache!.put(header.id, { formatVersion: header.version, createdAt: header.createdAt,
      ...(header.cwd === undefined ? {} : { cwd: header.cwd }), isSeeded: header.isSeeded ?? false, inheritedEventCount }, rows);
  }
  async removeRegistry(group: SessionGroup): Promise<void> {
    await this.requireSupported();
    if (group.members.some(({ id }) => this.sessions!.get(id) !== undefined)) throw new ArchiveError('session-loaded', 'A session became loaded before its registry could be updated.');
    const ids = new Set(group.members.map(({ id }) => id));
    await this.registry!.enqueueOperation(async () => {
      const table = this.registry!.requireTable();
      for (const workspaceId of this.registry!.requireState().workspaceIds) {
        if (!table.get(workspaceId)?.sessionIds.some((id) => ids.has(id))) continue;
        const record = await table.update(workspaceId, (current) => ({ ...current, sessionIds: current.sessionIds.filter((id) => !ids.has(id)), updatedAt: new Date().toISOString() }));
        const entity = this.registry!.entities.get(workspaceId);
        if (entity) entity.record = record;
      }
      const state = this.registry!.requireState();
      await this.registry!.setState({ ...state, archivedSessionIds: state.archivedSessionIds.filter((id) => !ids.has(id)), pinnedSessionIds: state.pinnedSessionIds.filter((id) => !ids.has(id)) });
      for (const id of ids) {
        await this.cache!.requireTable().delete(id);
        this.registry!.headers.delete(id);
        if (this.layout !== 'environment') {
          this.registry!.sessionPaths.delete(id);
          this.registry!.missingSessionPaths.delete(id);
          this.registry!.invalidSessionPaths.delete(id);
        }
      }
    });
    for (const id of ids) this.ctx.emit!('api-session/removed', id);
  }
  async restoreRegistry(group: SessionGroup): Promise<void> {
    await this.requireSupported();
    const restored: { member: SessionMember; snapshot: Snapshot }[] = [];
    for (const member of group.members) {
      const snapshot = await this.persistence!.stat(member.id);
      if (!snapshot || !sameSessionHeader(snapshot.header, member.header)) throw new ArchiveError('restore-identity', 'Restored session identity does not match the recorded session.');
      await this.restoreProjections(member);
      restored.push({ member, snapshot });
    }
    await this.registry!.enqueueOperation(async () => {
      const table = this.registry!.requireTable();
      if (this.splitStore) await this.registry!.indexHeaders(restored.map(({ snapshot }) => snapshot.header));
      for (const { member, snapshot } of restored) {
        if (!this.splitStore) await this.registry!.indexHeader(snapshot.header);
        const account = member.workspaceId ? table.get(member.workspaceId) : undefined;
        // A migrated workspace keeps its ID. Directories can move or be shared.
        if (member.workspaceId && account && (this.layout === 'environment'
          ? this.registry!.requireState().workspaceIds.includes(member.workspaceId)
          : account.path === member.workspacePath)) {
          const record = await table.update(member.workspaceId, (current) => {
            if (current.sessionIds.includes(member.id)) return current;
            const sessionIds = [...current.sessionIds];
            sessionIds.splice(Math.min(Math.max(member.accountIndex ?? sessionIds.length, 0), sessionIds.length), 0, member.id);
            return { ...current, sessionIds, updatedAt: new Date().toISOString() };
          });
          const entity = this.registry!.entities.get(member.workspaceId);
          if (entity) entity.record = record;
        }
      }
      const state = this.registry!.requireState();
      const archived = new Set(state.archivedSessionIds);
      // The selected root always returns to archived; descendants retain their prior archive state.
      for (const { member } of restored) if (member.id === group.sessionId || member.archived) archived.add(member.id);
      const pinned = new Set(state.pinnedSessionIds.filter((id) => !archived.has(id)));
      for (const { member } of restored) if (member.pinned && !archived.has(member.id)) pinned.add(member.id);
      await this.registry!.setState({ ...state, archivedSessionIds: [...archived], pinnedSessionIds: [...pinned] });
    });
    for (const { member, snapshot } of restored) {
      const header = snapshot.header;
      const projections = this.cached(header);
      // A metadata-only native list summary restores visibility without creating an Agent or rewriting logs.
      this.ctx.emit!('api-session/added', {
        sessionId: member.id, updatedAt: header.createdAt, agentAvailable: false, running: false, blank: false,
        ...(snapshot.formatStatus ? { formatStatus: snapshot.formatStatus } : {}),
        ...(typeof header.cwd === 'string' ? { cwd: header.cwd } : {}),
        ...(typeof header.parentSession === 'string' ? { parentSessionId: header.parentSession } : {}),
        ...(typeof header.origin === 'string' ? { origin: header.origin } : {}),
        projections: { kind: 'cached', asOfSeq: projections?.asOfSeq ?? 0, values: { ...(projections?.values ?? {}), title: member.title } },
      });
    }
  }
}
