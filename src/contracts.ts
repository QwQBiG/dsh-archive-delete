import type { UsageScanResult } from './storage-usage.js';
import type { UpdateOverview } from './update-contracts.js';
import type { IdleReleaseDiagnostics } from './host-diagnostics.js';
import type { PurgeHistoryEntry } from './purge-history.js';
import hostVersions from './host-versions.json' with { type: 'json' };
export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export const PACKAGE_NAME = '@qwqbig/dsh-archive-delete';
export const API_PATH = '/api/dsh-archive-delete';
export const SUPPORTED_DSH_VERSIONS: readonly string[] = Object.freeze(hostVersions);
export const SUPPORTED_DSH_VERSION = SUPPORTED_DSH_VERSIONS[0]!;
export const SUPPORTED_DSH_VERSION_LABEL = SUPPORTED_DSH_VERSIONS.join(' / ');
export function isSupportedDshVersion(version: string): boolean { return SUPPORTED_DSH_VERSIONS.includes(version); }

export interface SupportStatus {
  supported: boolean; version: string; platform: string; reason?: string; reasonCode?: string;
  idleRelease?: IdleReleaseDiagnostics;
}
export interface Activity { kind: string; label: string }
export interface SessionMember {
  id: string;
  title: string;
  directory: string;
  revision: string;
  header: JsonObject;
  workspaceId?: string;
  workspacePath?: string;
  accountIndex?: number;
  archived: boolean;
  pinned: boolean;
  loaded: boolean;
  activity: Activity[];
  sizeBytes: number;
}
export interface SessionGroup { sessionId: string; title: string; sessionsRoot: string; members: SessionMember[] }
export interface ArchivedSession {
  id: string; title: string; workspace: string; sizeBytes: number; descendantCount: number;
  pending?: boolean; pendingReason?: string;
}
export interface TrashEntry {
  id: string; sessionId: string; title: string; trashedAt: number; sizeBytes: number; memberCount: number;
}
export type Action = 'trash' | 'restore' | 'purge';
export type ItemStatus = 'moved' | 'pending' | 'restored' | 'purged' | 'cancelled' | 'skipped' | 'failed';
export interface ItemResult { id: string; title: string; status: ItemStatus; code?: string; message?: string }
export interface BatchResult {
  operationId: string; action: Action | 'cancel'; items: ItemResult[];
  counts: { succeeded: number; pending: number; skipped: number; failed: number };
}
export interface PreviewItem {
  id: string; title: string; sessionId: string; memberIds: string[]; sizeBytes: number;
  disposition: 'ready' | 'pending' | 'blocked'; code?: string; message?: string;
}
export interface Preview { id: string; action: Action; items: PreviewItem[]; expiresAt: number }
export interface DataIssue { scope: 'archive' | 'trash'; id?: string; code: string; message: string }
export interface Overview { support: SupportStatus; archived: ArchivedSession[]; trash: TrashEntry[]; recentResults: BatchResult[]; storageWorkspaces?: StorageWorkspace[]; issues?: DataIssue[]; purgeHistory?: PurgeHistoryEntry[] }
export interface StorageWorkspace { id: string; title: string; mainDirectoryOnly?: boolean }
export interface StorageOverview extends UsageScanResult {
  scope: 'host' | 'workspace';
  workspaces: StorageWorkspace[];
  workspaceId?: string;
}
export type ApiRequest =
  | { action: 'list' }
  | { action: 'preview'; operation: Action; ids: string[] }
  | { action: 'execute'; previewId: string; requestId: string }
  | { action: 'cancelPending'; ids: string[]; requestId: string }
  | { action: 'updates'; force: boolean }
  | { action: 'installUpdate'; candidateId: string; requestId: string }
  | { action: 'storage'; workspaceId?: string };
export type ApiResponse = { ok: true; value: Overview | Preview | BatchResult | StorageOverview | UpdateOverview } | { ok: false; error: { code: string; message: string; uncertain?: boolean } };
export interface ArchiveApi {
  list(): Promise<Overview>;
  preview(action: Action, ids: string[]): Promise<Preview>;
  execute(previewId: string, requestId: string): Promise<BatchResult>;
  cancelPending(ids: string[], requestId: string): Promise<BatchResult>;
  storage?(workspaceId?: string, signal?: AbortSignal): Promise<StorageOverview>;
  updates?(force?: boolean): Promise<UpdateOverview>;
  installUpdate?(candidateId: string, requestId: string): Promise<UpdateOverview>;
}
export interface Lease { release(): Promise<void> }
export type LeaseResult = { kind: 'acquired'; lease: Lease } | { kind: 'loaded'; message: string } | { kind: 'busy'; message: string };
export interface DshAdapter {
  capabilities(): Promise<SupportStatus>;
  listArchived(): Promise<ArchivedSession[]>;
  /** Read-only diagnostics from the latest archive listing; damaged records stay protected. */
  listIssues?(): readonly DataIssue[];
  inspect(sessionId: string): Promise<SessionGroup>;
  /** A read-only inspector scoped to one preview. Execution always calls inspect() again. */
  preparePreviewInspection?(): Promise<(sessionId: string) => Promise<SessionGroup>>;
  acquire(group: SessionGroup): Promise<LeaseResult>;
  /** Optional pinned host lifecycle capability. No active work or raw locks may be forced closed. */
  releaseIdle?(group: SessionGroup): Promise<boolean>;
  /** Read-only observation of the live host; it never releases owners or writes session data. */
  probeIdleRelease?(): Promise<IdleReleaseDiagnostics>;
  acquireLocated(group: SessionGroup, directories: (string | undefined)[]): Promise<LeaseResult>;
  removeRegistry(group: SessionGroup): Promise<void>;
  restoreRegistry(group: SessionGroup): Promise<void>;
}
export class ArchiveError extends Error {
  constructor(public readonly code: string, message: string, public readonly mutationOutcome?: 'unconfirmed' | 'not-started') { super(message); this.name = 'ArchiveError'; }
}
/** A durable mutation may exist; only its original request can resolve the outcome. */
export class UnconfirmedMutationError extends ArchiveError {
  constructor(code: string, message: string) { super(code, message, 'unconfirmed'); this.name = 'UnconfirmedMutationError'; }
}
