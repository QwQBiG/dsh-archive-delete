export const MANUAL_CHECK_INTERVAL_MS = 60_000;
export const STABLE_PLUGIN_VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export function stableVersionParts(value: unknown): number[] | undefined {
  if (typeof value !== 'string' || value.length > 64 || !STABLE_PLUGIN_VERSION.test(value)) return;
  const parts = value.split('.').map(Number); return parts.every(Number.isSafeInteger) ? parts : undefined;
}

export function isNewerVersion(version: string, previous: string): boolean {
  const current = STABLE_PLUGIN_VERSION.exec(version);
  const saved = STABLE_PLUGIN_VERSION.exec(previous);
  if (!current || !saved) return false;
  for (let part = 1; part <= 3; part++) {
    const left = current[part]!;
    const right = saved[part]!;
    if (left.length !== right.length) return left.length > right.length;
    if (left !== right) return left > right;
  }
  return false;
}

/** Public update data never grants a browser control over a URL or disk path. */
export interface UpdateCandidate {
  id: string;
  version: string;
  requiredDshVersion: string;
  publishedAt: string;
  releaseUrl: string;
  notes: string;
  assetBytes: number;
}
export interface UpdateInstallation {
  requestId: string;
  version: string;
  status: 'installing' | 'installed' | 'restart-required' | 'failed' | 'interrupted' | 'unknown';
  code?: string;
}
export type NativeUpdateSource = 'registry' | 'git';
export interface UpdateOverview {
  /** Desktop already owns the update path for this installation. */
  managedBy?: NativeUpdateSource;
  currentVersion: string;
  installedVersion: string;
  hostVersion: string;
  availability: 'unknown' | 'current' | 'available' | 'incompatible' | 'error';
  checkedAt?: number;
  nextCheckAt?: number;
  candidate?: UpdateCandidate;
  code?: string;
  canInstall: boolean;
  installation?: UpdateInstallation;
}
/** Release asset published with every updater-capable GitHub release. */
export interface ReleaseUpdateMetadata {
  schema: 1;
  packageName: '@qwqbig/dsh-archive-delete';
  version: string;
  requiredDshVersion: string;
  platforms: Array<'darwin' | 'win32'>;
  asset: { name: string; bytes: number; sha256: string };
}
