import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { link, lstat, mkdir, open, readdir, rename, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { ArchiveError } from './contracts.js';
import { assertPrivateDirectory, readBoundedJson, syncDirectory } from './filesystem.js';
import { isNewerVersion, MANUAL_CHECK_INTERVAL_MS, STABLE_PLUGIN_VERSION, type UpdateCandidate, type UpdateInstallation, type UpdateOverview } from './update-contracts.js';
import type { InstalledUpdateTarget, UpdateHost } from './update-host-types.js';
import type { ReleaseCheck, UpdateSource } from './update-source-types.js';
import { UpdateRateLimitError } from './update-source-types.js';

const DAY = 24 * 60 * 60_000;
const RETRY = 60 * 60_000;
const UUID = /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const bounded = (value: unknown, maximum: number): value is string => typeof value === 'string' && value.length > 0 && value.length <= maximum && !value.includes('\0');
const errorCode = (error: unknown): string => error instanceof ArchiveError && /^update-[a-z-]+$/.test(error.code) ? error.code : 'update-failed';
function candidate(value: unknown): value is UpdateCandidate {
  return record(value) && bounded(value.id, 512) && typeof value.version === 'string' && STABLE_PLUGIN_VERSION.test(value.version)
    && bounded(value.requiredDshVersion, 100) && bounded(value.publishedAt, 100)
    && value.releaseUrl === `https://github.com/QwQBiG/dsh-archive-delete/releases/tag/v${value.version}`
    && typeof value.notes === 'string' && value.notes.length <= 64_000
    && Number.isSafeInteger(value.assetBytes) && Number(value.assetBytes) > 0 && Number(value.assetBytes) <= 16 * 1024 * 1024;
}
interface SavedInstallation extends UpdateInstallation { candidateId: string; startedAt: number }
function savedInstallation(value: unknown): SavedInstallation {
  if (!record(value) || typeof value.requestId !== 'string' || !UUID.test(value.requestId) || !bounded(value.candidateId, 512)
    || typeof value.version !== 'string' || !STABLE_PLUGIN_VERSION.test(value.version)
    || typeof value.startedAt !== 'number' || !Number.isSafeInteger(value.startedAt) || value.startedAt < 0
    || typeof value.status !== 'string' || !['installing', 'installed', 'restart-required', 'failed', 'interrupted', 'unknown'].includes(value.status)
    || (value.code !== undefined && (typeof value.code !== 'string' || value.code.length > 1000 || value.code.includes('\0'))))
    throw new ArchiveError('update-state-unsafe', 'The saved update operation is invalid.');
  return value as unknown as SavedInstallation;
}
type UpdateStateFile = 'check.json' | 'installation.json' | `${string}.request.json`;
interface Cache { schema: 1; currentVersion: string; hostVersion: string; checkedAt: number; nextCheckAt: number; check: Omit<ReleaseCheck, 'pinned' | 'availability'> & { availability: UpdateOverview['availability'] } }
interface Options {
  root: string;
  host: UpdateHost;
  source: UpdateSource;
  beginUpdate(): Promise<(restartRequired?: boolean) => void>;
  now?(): number;
}

/** A small private update journal, independent of session recovery receipts. */
class UpdateStore {
  private readonly profileKey: string;
  constructor(readonly root: string, profileId: string) { this.profileKey = createHash('sha256').update(profileId).digest('hex'); }
  async initialize(): Promise<void> {
    await assertPrivateDirectory(this.root);
    for (const path of [this.area(), this.packages()]) {
      let created = false;
      try { await mkdir(path, { mode: 0o700 }); created = true; }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
      await assertPrivateDirectory(path);
      if (created) await syncDirectory(dirname(path));
      for (const name of await readdir(path)) if (/^\.update-[a-f\d-]{36}\.tmp$/.test(name)) {
        const temporary = join(path, name); const st = await lstat(temporary);
        if (!st.isFile() || st.isSymbolicLink()) throw new ArchiveError('update-state-unsafe', 'A temporary update file is unsafe.');
        await unlink(temporary);
      }
    }
  }
  area(): string { return join(this.root, 'updates'); }
  packages(): string { return join(this.area(), 'packages'); }
  async read(name: UpdateStateFile): Promise<unknown> {
    await assertPrivateDirectory(this.area());
    try { return await readBoundedJson(join(this.area(), `${this.profileKey}.${name}`), 128 * 1024); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined; throw error; }
  }
  async write(name: UpdateStateFile, value: unknown): Promise<void> {
    await assertPrivateDirectory(this.root); await assertPrivateDirectory(this.area());
    const target = join(this.area(), `${this.profileKey}.${name}`); const temporary = join(this.area(), `.update-${randomUUID()}.tmp`);
    try {
      try { const before = await lstat(target); if (!before.isFile() || before.isSymbolicLink()) throw new ArchiveError('update-state-unsafe', 'Update metadata is unsafe.'); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
      const handle = await open(temporary, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | (constants.O_NOFOLLOW ?? 0), 0o600);
      try { await handle.writeFile(JSON.stringify(value)); await handle.sync(); } finally { await handle.close(); }
      await rename(temporary, target); await syncDirectory(this.area());
    } finally { await unlink(temporary).catch(() => {}); }
  }
  async request(requestId: string): Promise<SavedInstallation | undefined> {
    if (!UUID.test(requestId)) throw new ArchiveError('invalid-request', 'A valid update request identifier is required.');
    const value = await this.read(`${requestId}.request.json`);
    if (value === undefined) return;
    const saved = savedInstallation(value);
    if (saved.requestId !== requestId) throw new ArchiveError('update-state-unsafe', 'The saved update request identity changed.');
    return saved;
  }
  async writeRequest(value: SavedInstallation): Promise<void> {
    savedInstallation(value);
    await this.write(`${value.requestId}.request.json`, value);
  }
  async clearLatestInstallation(): Promise<void> {
    await assertPrivateDirectory(this.root);
    await assertPrivateDirectory(this.area());
    const target = join(this.area(), `${this.profileKey}.installation.json`);
    try {
      const current = await lstat(target);
      if (!current.isFile() || current.isSymbolicLink()) throw new ArchiveError('update-state-unsafe', 'Update metadata is unsafe.');
      await unlink(target);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    await syncDirectory(this.area());
  }
  async package(version: string, digest: string, size: number, download: () => Promise<Uint8Array>): Promise<string> {
    if (!STABLE_PLUGIN_VERSION.test(version) || !/^[a-f\d]{64}$/.test(digest) || !Number.isSafeInteger(size) || size < 1 || size > 16 * 1024 * 1024) throw new ArchiveError('update-integrity', 'The release package failed its checksum.');
    await assertPrivateDirectory(this.root); await assertPrivateDirectory(this.area()); await assertPrivateDirectory(this.packages());
    const target = join(this.packages(), `${version}-${digest}.tgz`);
    const verifyExisting = async (): Promise<void> => {
      const before = await lstat(target, { bigint: true });
      if (!before.isFile() || before.isSymbolicLink() || before.size !== BigInt(size)) throw new ArchiveError('update-state-unsafe', 'A cached update package is unsafe.');
      const handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      try {
        const held = await handle.stat({ bigint: true });
        if (!held.isFile() || held.dev !== before.dev || held.ino !== before.ino || held.size !== before.size || held.mtimeNs !== before.mtimeNs)
          throw new ArchiveError('update-integrity', 'The cached release package changed.');
        const data = Buffer.alloc(size);
        let offset = 0;
        while (offset < size) {
          const { bytesRead } = await handle.read(data, offset, size - offset, offset);
          if (!bytesRead) break;
          offset += bytesRead;
        }
        const after = await lstat(target, { bigint: true });
        if (offset !== size || after.size !== before.size || after.mtimeNs !== before.mtimeNs || after.ctimeNs !== before.ctimeNs
          || after.dev !== before.dev || after.ino !== before.ino || after.isSymbolicLink()
          || createHash('sha256').update(data).digest('hex') !== digest) throw new ArchiveError('update-integrity', 'The cached release package changed.');
      } finally { await handle.close(); }
    };
    try { await verifyExisting(); return target; }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
    const bytes = await download();
    if (bytes.length !== size || createHash('sha256').update(bytes).digest('hex') !== digest)
      throw new ArchiveError('update-integrity', 'The release package failed its checksum.');
    await assertPrivateDirectory(this.root); await assertPrivateDirectory(this.area()); await assertPrivateDirectory(this.packages());
    // Exclusive publication never overwrites a previous confirmed archive.
    const temporary = join(this.packages(), `.update-${randomUUID()}.tmp`);
    try {
      const handle = await open(temporary, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | (constants.O_NOFOLLOW ?? 0), 0o600);
      try { await handle.writeFile(bytes); await handle.sync(); } finally { await handle.close(); }
      try { await link(temporary, target); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; await verifyExisting(); }
    } finally { await unlink(temporary).catch(() => {}); }
    await syncDirectory(this.packages()); await verifyExisting(); return target;
  }
}

/** Discovery is read-only and cached. Only a fresh explicit owner confirmation
 * can cross the native profile-management boundary. */
export class UpdateService {
  private readonly store: UpdateStore;
  private readonly now: () => number;
  private cache: Cache | undefined;
  private checkPromise: Promise<void> | undefined;
  private checkAbort: AbortController | undefined;
  private installAbort: AbortController | undefined;
  private installation: SavedInstallation | undefined;
  private installPromise: Promise<UpdateOverview> | undefined;
  private activeRequest: { requestId: string; candidateId: string } | undefined;
  private interval: ReturnType<typeof setInterval> | undefined;
  private closed = false;
  private installedVersion: string;
  private managedBy: InstalledUpdateTarget['managedBy'];
  private runtimeIssue: string | undefined;
  constructor(private readonly options: Options) {
    this.store = new UpdateStore(options.root, options.host.profileId); this.now = options.now ?? Date.now;
    this.installedVersion = options.host.loadedVersion;
  }
  async initialize(): Promise<void> {
    const target = await this.options.host.installed();
    this.installedVersion = target.version;
    this.managedBy = target.managedBy;
    this.runtimeIssue = target.runtimeIssue;
    if (this.managedBy) {
      // A previous tarball's cache and receipts do not describe a native update.
      if (this.installedVersion !== this.options.host.loadedVersion) {
        const release = await this.options.beginUpdate(); release(true);
      }
      return;
    }
    await this.store.initialize();
    const cached = await this.store.read('check.json');
    if (record(cached) && cached.schema === 1 && cached.currentVersion === this.options.host.loadedVersion && cached.hostVersion === this.options.host.hostVersion
      && typeof cached.checkedAt === 'number' && Number.isSafeInteger(cached.checkedAt) && cached.checkedAt >= 0 && cached.checkedAt <= this.now()
      && typeof cached.nextCheckAt === 'number' && Number.isSafeInteger(cached.nextCheckAt) && cached.nextCheckAt >= cached.checkedAt && cached.nextCheckAt <= cached.checkedAt + 7 * DAY
      && record(cached.check) && ['current', 'available', 'incompatible', 'error'].includes(String(cached.check.availability))
      && (cached.check.code === undefined || /^update-[a-z-]+$/.test(String(cached.check.code)))
      && (cached.check.candidate === undefined || candidate(cached.check.candidate))) this.cache = cached as unknown as Cache;
    const saved = await this.store.read('installation.json');
    if (saved !== undefined) {
      const latest = savedInstallation(saved);
      const receipt = await this.store.request(latest.requestId);
      if (receipt && (receipt.candidateId !== latest.candidateId || receipt.version !== latest.version))
        throw new ArchiveError('update-state-unsafe', 'The saved update request binding changed.');
      const installation = receipt ?? latest;
      const loaded = this.options.host.loadedVersion;
      if (this.installedVersion === loaded && isNewerVersion(loaded, installation.version)) {
        // Preserve the result for request replay, even if only the legacy
        // latest record exists. Publish that receipt before removing the pointer.
        if (['installing', 'restart-required', 'unknown'].includes(installation.status))
          await this.store.writeRequest({ ...installation, status: 'interrupted' });
        else if (!receipt) await this.store.writeRequest(installation);
        await this.store.clearLatestInstallation();
      } else {
        this.installation = installation;
        if (['installing', 'installed', 'restart-required', 'unknown'].includes(installation.status)) {
          this.installation = { ...installation, status: this.installedVersion === installation.version
            ? loaded === this.installedVersion ? 'installed' : 'restart-required'
            : loaded === this.installedVersion ? 'interrupted' : 'unknown' };
          if (this.installation.status === 'installed') delete this.installation.code;
        }
        // The request receipt is authoritative if publication of the latest
        // state was interrupted. Legacy latest-only records migrate here.
        await this.saveInstallation(this.installation);
      }
    }
    if (this.installedVersion !== this.options.host.loadedVersion || ['restart-required', 'unknown'].includes(this.installation?.status ?? '')) {
      const release = await this.options.beginUpdate(); release(true);
    }
  }
  start(): void {
    if (this.closed || this.managedBy || !this.options.host.canInstall || this.interval) return;
    void this.info().catch(() => {});
    this.interval = setInterval(() => { void this.info().catch(() => {}); }, RETRY);
    this.interval.unref();
  }
  private async saveInstallation(value: SavedInstallation): Promise<void> {
    await this.store.writeRequest(value);
    await this.store.write('installation.json', value);
  }
  private overview(installation = this.installation): UpdateOverview {
    const versions = { currentVersion: this.options.host.loadedVersion, installedVersion: this.installedVersion, hostVersion: this.options.host.hostVersion };
    const receipt = installation ? { installation: { requestId: installation.requestId, version: installation.version, status: installation.status,
      ...(installation.code ? { code: installation.code } : {}) } } : {};
    if (this.runtimeIssue && !['installing', 'unknown', 'restart-required'].includes(installation?.status ?? ''))
      return { ...versions, ...receipt, availability: 'error', canInstall: false, code: this.runtimeIssue };
    if (this.managedBy) return { ...versions, availability: 'unknown', canInstall: false, managedBy: this.managedBy };
    return { ...versions,
      availability: this.cache?.check.availability ?? 'unknown', canInstall: this.options.host.canInstall && !this.closed,
      ...(this.cache ? { checkedAt: this.cache.checkedAt, nextCheckAt: this.cache.nextCheckAt,
        ...(this.cache.check.candidate ? { candidate: this.cache.check.candidate } : {}), ...(this.cache.check.code ? { code: this.cache.check.code } : {}) } : {}),
      ...receipt };
  }
  async info(force = false): Promise<UpdateOverview> {
    if (this.closed) throw new ArchiveError('update-stopping', 'The plugin is stopping.');
    if (!this.installPromise) await this.reconcileInstallation();
    if (this.installPromise || this.installedVersion !== this.options.host.loadedVersion) return this.overview();
    const now = this.now();
    const rateLimited = this.cache?.check.code === 'update-rate-limited' && now < this.cache.nextCheckAt;
    // A live clock correction invalidates an observation from the future, but
    // must not shorten a server-provided retry deadline.
    const due = !this.cache || now >= this.cache.nextCheckAt || (now < this.cache.checkedAt && !rateLimited);
    const manual = force && !rateLimited && (!this.cache || now - this.cache.checkedAt >= MANUAL_CHECK_INTERVAL_MS);
    if (!this.checkPromise && (due || force || this.runtimeIssue || this.managedBy)) {
      const abort = new AbortController(); this.checkAbort = abort;
      const checking = (async () => {
        const target = await this.options.host.installed();
        if (this.closed || this.installPromise || this.installedVersion !== this.options.host.loadedVersion) return;
        if (target.version !== this.installedVersion) {
          this.installedVersion = target.version;
          const release = await this.options.beginUpdate(); release(true);
          return;
        }
        // The running instance may outlive a source change. A switch away from
        // Desktop requires reopening the tarball journal on a fresh startup.
        if (this.managedBy && !target.managedBy) {
          this.runtimeIssue = 'update-source-reload';
          return;
        }
        this.runtimeIssue = target.runtimeIssue;
        if (target.managedBy && !['installing', 'unknown', 'restart-required'].includes(this.installation?.status ?? ''))
          this.managedBy = target.managedBy;
        if (target.managedBy || this.runtimeIssue || (!due && !manual)) return;
        const checkedAt = this.now();
        try {
          const check = await this.options.source.check(abort.signal);
          this.cache = { schema: 1, currentVersion: this.options.host.loadedVersion, hostVersion: this.options.host.hostVersion,
            checkedAt, nextCheckAt: checkedAt + DAY, check: { availability: check.availability,
              ...(check.candidate ? { candidate: check.candidate } : {}), ...(check.code ? { code: check.code } : {}) } };
          await this.store.write('check.json', this.cache);
        } catch (error) {
          if (abort.signal.aborted && this.closed) return;
          // Keep the previous candidate visible, but explicitly mark the failed
          // observation rather than claiming it is current.
          this.cache = { schema: 1, currentVersion: this.options.host.loadedVersion, hostVersion: this.options.host.hostVersion,
            checkedAt, nextCheckAt: Math.max(checkedAt + RETRY, error instanceof UpdateRateLimitError ? Math.min(checkedAt + 7 * DAY, error.retryAt) : 0), check: { availability: 'error', code: errorCode(error),
              ...(this.cache?.check.candidate ? { candidate: this.cache.check.candidate } : {}) } };
          await this.store.write('check.json', this.cache).catch(() => {});
        }
      })();
      this.checkPromise = checking;
      void checking.finally(() => { if (this.checkPromise === checking) { this.checkPromise = undefined; this.checkAbort = undefined; } }).catch(() => {});
    }
    await this.checkPromise;
    return this.overview();
  }
  async install(candidateId: string, requestId: string): Promise<UpdateOverview> {
    if (!UUID.test(requestId) || !bounded(candidateId, 512)) throw new ArchiveError('invalid-request', 'A valid update confirmation is required.');
    if (this.managedBy) throw new ArchiveError('update-managed', 'Use Desktop to update this installation.');
    if (this.activeRequest?.requestId === requestId) {
      if (this.activeRequest.candidateId !== candidateId) throw new ArchiveError('update-request-conflict', 'This request belongs to a different update.');
      return this.installPromise!;
    }
    if (this.installation?.requestId === requestId) {
      if (this.installation.candidateId !== candidateId) throw new ArchiveError('update-request-conflict', 'This request belongs to a different update.');
      if (this.installPromise) return this.installPromise;
      if (this.closed) throw new ArchiveError('update-stopping', 'The plugin is stopping.');
      await this.reconcileInstallation();
      return this.overview();
    }
    const previous = await this.store.request(requestId);
    if (previous && previous.candidateId !== candidateId) throw new ArchiveError('update-request-conflict', 'This request belongs to a different update.');
    // Another confirmation can enter while its receipt is being read. Repeat
    // admission before either replaying an old result or starting native work.
    if (this.activeRequest?.requestId === requestId) {
      if (this.activeRequest.candidateId !== candidateId) throw new ArchiveError('update-request-conflict', 'This request belongs to a different update.');
      return this.installPromise!;
    }
    if (this.installation?.requestId === requestId) {
      if (this.installation.candidateId !== candidateId) throw new ArchiveError('update-request-conflict', 'This request belongs to a different update.');
      if (this.installPromise) return this.installPromise;
      if (this.closed) throw new ArchiveError('update-stopping', 'The plugin is stopping.');
      await this.reconcileInstallation(); return this.overview();
    }
    if (this.closed || !this.options.host.canInstall) throw new ArchiveError('update-unavailable', 'The native plugin manager is unavailable.');
    if (this.installPromise || this.installedVersion !== this.options.host.loadedVersion
      || ['installing', 'restart-required', 'unknown'].includes(this.installation?.status ?? '')) throw new ArchiveError('update-in-progress', 'An update is already running or waiting for a restart.');
    if (previous) {
      // A request intent without the latest-state publication never reached
      // the manager. Keep that UUID consumed after an interrupted admission.
      if (previous.status === 'installing') {
        previous.status = 'interrupted'; await this.store.writeRequest(previous);
        if (this.installPromise || this.installedVersion !== this.options.host.loadedVersion
          || ['installing', 'restart-required', 'unknown'].includes(this.installation?.status ?? ''))
          throw new ArchiveError('update-in-progress', 'An update is already running or waiting for a restart.');
      }
      return this.overview(previous);
    }
    if (this.managedBy) throw new ArchiveError('update-managed', 'Use Desktop to update this installation.');
    if (this.cache?.check.availability !== 'available' || this.cache.check.candidate?.id !== candidateId)
      throw new ArchiveError('update-changed', 'Check updates again and review the current release.');
    const reviewed = this.cache.check.candidate;
    // Admission is synchronous: parallel confirmations cannot both download or
    // enter the native manager before the durable request exists.
    this.activeRequest = { requestId, candidateId };
    const task = this.runInstall(reviewed, candidateId, requestId);
    this.installPromise = task;
    void task.finally(() => { if (this.installPromise === task) { this.installPromise = undefined; this.activeRequest = undefined; } }).catch(() => {});
    return task;
  }
  /** A lost manager reply never authorizes a second installation. Re-read the
   * native profile to settle an already installed target; an old or unreadable
   * target alone cannot prove that a delegated package operation has stopped. */
  private async reconcileInstallation(): Promise<void> {
    const saved = this.installation;
    if (!saved || !['installing', 'unknown', 'restart-required'].includes(saved.status)) return;
    let installed: string;
    try { installed = (await this.options.host.installed()).version; }
    catch { return; }
    this.installedVersion = installed;
    if (installed !== saved.version || this.installation !== saved || this.installPromise) return;
    const status = installed === this.options.host.loadedVersion ? 'installed' : 'restart-required';
    if (saved.status === status && saved.code === undefined) return;
    this.installation = { ...saved, status };
    delete this.installation.code;
    await this.saveInstallation(this.installation);
  }
  private async runInstall(reviewed: UpdateCandidate, candidateId: string, requestId: string): Promise<UpdateOverview> {
    let release: ((restartRequired?: boolean) => void) | undefined;
    let managerCalled = false;
    let recordedOutcome: SavedInstallation | undefined;
    const abort = new AbortController(); this.installAbort = abort;
    const budget = setTimeout(() => abort.abort(new ArchiveError('update-timeout', 'Update verification exceeded its time budget.')), 30_000);
    const checkStopped = () => {
      if (this.closed) throw new ArchiveError('update-stopping', 'The plugin stopped before installation.');
      if (abort.signal.aborted) throw new ArchiveError('update-timeout', 'Update verification exceeded its time budget.');
    };
    try {
      const before = await this.options.host.installed();
      checkStopped();
      if (before.managedBy) throw new ArchiveError('update-managed', 'Use Desktop to update this installation.');
      if (before.runtimeIssue) throw new ArchiveError(before.runtimeIssue, 'Repair the Desktop plugin manager before upgrading.');
      if (before.version !== this.options.host.loadedVersion) throw new ArchiveError('update-restart-required', 'Restart DSH before continuing.');
      const checked = await this.options.source.check(abort.signal);
      checkStopped();
      if (checked.availability !== 'available' || checked.pinned?.candidate.id !== candidateId || checked.candidate?.version !== reviewed.version)
        throw new ArchiveError('update-changed', 'The release changed. Review a fresh update before installing.');
      await this.options.source.revalidate(checked.pinned, abort.signal);
      checkStopped();
      const pin = checked.pinned;
      const packagePath = await this.store.package(reviewed.version, pin.sha256, pin.candidate.assetBytes, async () => {
        checkStopped();
        const bytes = await this.options.source.download(pin, abort.signal);
        checkStopped();
        return bytes;
      });
      checkStopped();
      const installed = await this.options.host.installed();
      if (installed.managedBy || installed.source !== before.source) throw new ArchiveError('update-changed', 'The installation source changed.');
      if (installed.runtimeIssue) throw new ArchiveError(installed.runtimeIssue, 'Repair the Desktop plugin manager before upgrading.');
      if (installed.version !== this.options.host.loadedVersion) throw new ArchiveError('update-restart-required', 'A different version is already installed. Restart DSH before continuing.');
      if (this.closed) throw new ArchiveError('update-stopping', 'The plugin stopped before installation.');
      release = await this.options.beginUpdate();
      if (this.closed) throw new ArchiveError('update-stopping', 'The plugin stopped before installation.');
      this.installation = { requestId, candidateId, version: reviewed.version, status: 'installing', startedAt: this.now() };
      await this.saveInstallation(this.installation);
      if (this.closed) throw new ArchiveError('update-stopping', 'The plugin stopped before installation.');
      checkStopped(); clearTimeout(budget);
      managerCalled = true;
      const result = await this.options.host.install(packagePath, reviewed.version, requestId);
      this.installedVersion = (await this.options.host.installed()).version;
      const status = this.installedVersion === reviewed.version
        ? result.status === 'installed' ? 'installed' : result.status === 'restart-required' ? 'restart-required' : 'unknown'
        : result.status === 'failed' && this.installedVersion === this.options.host.loadedVersion ? 'failed' : 'unknown';
      this.installation = { ...this.installation, status, ...(result.code ? { code: result.code } : {}) };
      await this.store.writeRequest(this.installation);
      recordedOutcome = this.installation;
      await this.store.write('installation.json', this.installation);
      release(status === 'restart-required' || status === 'unknown' || this.installedVersion !== this.options.host.loadedVersion);
      release = undefined;
      return this.overview();
    } catch (error) {
      // Once the canonical result is durable, failure to refresh the latest
      // state's copy must not turn a completed attempt into an unknown one.
      if (recordedOutcome) {
        this.installation = recordedOutcome;
        release?.(recordedOutcome.status === 'restart-required' || recordedOutcome.status === 'unknown'
          || this.installedVersion !== this.options.host.loadedVersion);
        release = undefined;
        return this.overview();
      }
      let changed = managerCalled;
      try { this.installedVersion = (await this.options.host.installed()).version; changed ||= this.installedVersion !== this.options.host.loadedVersion; } catch { /* Uncertain disk state stays protected. */ }
      try {
        if (this.installation?.requestId === requestId || managerCalled) {
          this.installation = { requestId, candidateId, version: reviewed.version, startedAt: this.installation?.startedAt ?? this.now(),
            status: changed ? 'unknown' : 'failed', code: errorCode(error) };
          await this.saveInstallation(this.installation);
        }
      } finally { release?.(changed); release = undefined; }
      if (managerCalled) return this.overview();
      throw error;
    } finally { clearTimeout(budget); if (this.installAbort === abort) this.installAbort = undefined; release?.(true); }
  }
  async close(): Promise<void> {
    this.closed = true; if (this.interval) clearInterval(this.interval);
    this.checkAbort?.abort(); await this.checkPromise?.catch(() => {});
    this.installAbort?.abort();
    // The host owns an admitted installation. Awaiting it here would deadlock
    // self-replacement when HMR is already awaiting this plugin's disposal.
  }
}
