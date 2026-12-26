import React, { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import type { NativePrimitives } from './client-ui.js';
import { formatTimestamp } from './client-format.js';
import { PACKAGE_NAME } from './contracts.js';
import { UpdateClientController } from './update-client.js';
import { isNewerVersion, MANUAL_CHECK_INTERVAL_MS, stableVersionParts, type UpdateOverview } from './update-contracts.js';

export const updateEn = {
  updateTitle: 'Plugin updates', updateCurrent: 'Running {version}', updateInstalled: 'Installed {version}', updateCheck: 'Check for updates', updateChecking: 'Checking GitHub…',
  updateAutomatic: 'Checks daily. Confirm an update to install it.',
  updateRegistry: 'Update in the Versions section of plugin details.',
  updateGit: 'Check for updates in DSH’s Discover tab.',
  updateSourceReload: 'The installation source changed. Reopen DSH to refresh update settings.',
  updateManaged: 'Use the DSH plugin manager to update this installation.',
  updateRuntime: 'Plugin manager needs repair', updateRuntimeCheck: 'Recheck installation',
  updateRuntimeMissing: 'DSH cannot start pnpm. Repair Desktop with the official installer and keep your DSH data folder.',
  updateRuntimeLink: 'The primary-runtime link is broken. Check its target or repair Desktop with the official installer.',
  updateCurrentStatus: 'This version is up to date.', updateUnknownStatus: 'The latest version has not been checked.',
  updateAvailable: '{version} is available', updateIncompatible: 'No verified update is available for this DSH version.',
  updateChecked: 'Last checked: {time}', updateReview: 'Review update', updateRelease: 'Release details', updatePreviousRelease: 'Previously found release', updateNotes: 'What changed',
  updateConfirmTitle: 'Install version {version}?', updateConfirm: 'Confirm upgrade', updateCancel: 'Cancel',
  updateScope: 'Updates this plugin in the current profile. Reopen DSH if prompted after installation.',
  updateInstalling: 'Verifying and installing the confirmed update…', updateRestart: 'The new version is installed. Fully quit DSH and reopen it to finish loading it.',
  updateDone: 'The new version is installed and active.', updateFailed: 'The last attempt to install {version} failed.', updateInterrupted: 'The last attempt to install {version} was interrupted.',
  updateUnknownOutcome: 'Check the installation status to continue. Fully quit and reopen DSH if the result remains unresolved.', updateReconcile: 'Check installation status', updateRetry: 'Recheck confirmed request',
  updateUnavailable: 'The native update manager is unavailable in this profile.', updateBusy: 'Finish the current operation before upgrading.',
  updateErrorNetwork: 'Could not fetch the release from GitHub.', updateErrorTimeout: 'The GitHub request timed out.',
  updateManualRetryAt: 'You can check GitHub again at {time}.',
  updateNpmVersions: 'View {name} on npm',
  updateNpmVersion: 'Newer version on npm',
  updateNpmGuide: 'Choose a published version that supports DSH {host}. In Plugins → Add plugin, paste its download link or the full path to the downloaded file.',
  updateNpmDownload: 'Download v{version} from npm',
  updateNpmInvalid: 'Enter a stable version newer than {version}, using three numbers separated by dots.',
  updateErrorService: 'The plugin service could not be reached. Check that the plugin is loaded, then try again.',
  updateErrorRate: 'GitHub has limited update requests. Try checking again later.', updateErrorChanged: 'The release changed. Check again and review the new details.',
  updateErrorIntegrity: 'Package verification failed. Check for updates again.',
  updateErrorState: 'Update records or the cached package need attention. Check host diagnostics before retrying.',
  updateErrorHost: 'The native manager could not complete this upgrade. Check host diagnostics and the installed version.',
  updateErrorGeneric: 'The update could not be completed. Check again or inspect the host diagnostics.',
  updateDetails: 'Diagnostic code', updateAttemptDetails: 'Last upgrade diagnostic code', updateNoNotes: 'This release has no notes.', updateWaiting: 'Archive changes are paused for this plugin update.',
  updateCheckCompact: 'Check', updateCheckingCompact: 'Checking…', updateCurrentCompact: 'Up to date', updateUnknownCompact: 'Not checked',
  updateIncompatibleCompact: 'No compatible update', updateInstallingCompact: 'Installing…', updateRestartCompact: 'Restart required',
  updateUncertainCompact: 'Outcome uncertain',
  updateDoneCompact: 'Installed', updateErrorCompact: 'Check failed', updateMore: 'Details',
} as const;
export const updateZh: Record<keyof typeof updateEn, string> = {
  updateTitle: '插件更新', updateCurrent: '正在运行 {version}', updateInstalled: '已安装 {version}', updateCheck: '检查更新', updateChecking: '正在检查 GitHub…',
  updateAutomatic: '每天检查更新，确认后安装。',
  updateRegistry: '在插件详情的「版本」中更新。', updateGit: '在 DSH「发现」页检查更新。',
  updateSourceReload: '安装来源已变更，请重新打开 DSH 以切换更新方式。',
  updateManaged: '请在 DSH 插件管理器中更新。',
  updateRuntime: '插件管理器需要修复', updateRuntimeCheck: '重新检测',
  updateRuntimeMissing: 'DSH 无法启动 pnpm。请用官方安装包修复桌面端，保留原有数据目录。',
  updateRuntimeLink: 'primary-runtime 目录联接已失效。请核对目标目录，或用官方安装包修复桌面端。',
  updateCurrentStatus: '当前版本已是最新。', updateUnknownStatus: '尚未检查最新版本。',
  updateAvailable: '发现新版本 {version}', updateIncompatible: '暂无已验证兼容当前 DSH 的更新。',
  updateChecked: '上次检查：{time}', updateReview: '查看并升级', updateRelease: '发行详情', updatePreviousRelease: '上次查到的版本', updateNotes: '更新内容',
  updateConfirmTitle: '安装版本 {version}？', updateConfirm: '确认升级', updateCancel: '取消',
  updateScope: '升级当前 profile 中的插件。安装后如有提示，请重新打开 DSH。',
  updateInstalling: '正在校验并安装已确认的更新…', updateRestart: '新版本已安装，请完整退出 DSH 并重新打开，完成新版加载。',
  updateDone: '新版本已安装并生效。', updateFailed: '上次安装 {version} 失败。', updateInterrupted: '上次安装 {version} 时中断。',
  updateUnknownOutcome: '请核对安装状态后继续；结果仍待确认时，完整退出并重新打开 DSH。', updateReconcile: '核对安装状态', updateRetry: '重新核对此次请求',
  updateUnavailable: '当前 profile 的原生更新管理器不可用。', updateBusy: '请先完成当前操作，再升级插件。',
  updateErrorNetwork: '无法从 GitHub 获取发行信息。', updateErrorTimeout: '请求 GitHub 超时。',
  updateManualRetryAt: '{time} 起可以重新检查 GitHub。',
  updateNpmVersions: '在 npm 查看 {name}',
  updateNpmVersion: 'npm 版本号',
  updateNpmGuide: '选一个支持 DSH {host} 的已发布版本。在「插件 → 添加插件」粘贴下载链接，或输入已下载文件的完整路径。',
  updateNpmDownload: '从 npm 下载 v{version}',
  updateNpmInvalid: '请输入高于 {version} 的稳定版本号，格式为三段数字，以点分隔。',
  updateErrorService: '无法连接插件服务，请确认插件已加载后再试。',
  updateErrorRate: 'GitHub 限制了更新请求，请稍后重新检查。', updateErrorChanged: '发行内容已变化，请重新检查并核对新版说明。',
  updateErrorIntegrity: '安装包校验失败，请重新检查更新。',
  updateErrorState: '更新记录或缓存安装包需要处理，请查看宿主诊断后再试。',
  updateErrorHost: '原生管理器未完成此次升级，请核对宿主诊断与已安装版本。',
  updateErrorGeneric: '更新未能完成，请重新检查或查看宿主诊断。',
  updateDetails: '诊断代码', updateAttemptDetails: '上次升级诊断代码', updateNoNotes: '此版本未提供更新说明。', updateWaiting: '插件升级期间暂停归档变更。',
  updateCheckCompact: '检查更新', updateCheckingCompact: '检查中…', updateCurrentCompact: '已是最新', updateUnknownCompact: '尚未检查',
  updateIncompatibleCompact: '暂无兼容更新', updateInstallingCompact: '安装中…', updateRestartCompact: '需要重启',
  updateUncertainCompact: '结果待核对',
  updateDoneCompact: '已安装', updateErrorCompact: '检查失败', updateMore: '详情',
};
type Key = keyof typeof updateEn;
type T = (key: Key | 'dateLocale', values?: Record<string, string | number>) => string;
function runtimeFailure(code: string): boolean {
  return ['desktop-primary-runtime-missing', 'desktop-primary-runtime-link-broken', 'desktop-pnpm-missing', 'desktop-pnpm-unreadable'].includes(code);
}
function reason(code: string, t: T): string {
  if (code === 'desktop-primary-runtime-link-broken') return t('updateRuntimeLink');
  if (runtimeFailure(code)) return t('updateRuntimeMissing');
  if (code === 'update-source-reload') return t('updateSourceReload');
  if (code === 'update-managed') return t('updateManaged');
  if (code === 'update-in-progress') return t('updateBusy');
  if (code === 'update-restart-required') return t('updateRestart');
  if (code === 'update-service-unavailable') return t('updateErrorService');
  if (code === 'update-timeout') return t('updateErrorTimeout');
  if (/rate/.test(code)) return t('updateErrorRate');
  if (/network|timeout|unreachable/.test(code)) return t('updateErrorNetwork');
  if (/changed|stale/.test(code)) return t('updateErrorChanged');
  if (/integrity|checksum|package-invalid|metadata|unsafe-archive|response-too-large|redirect-rejected/.test(code)) return t('updateErrorIntegrity');
  if (/state|cache|path/.test(code)) return t('updateErrorState');
  if (/unavailable/.test(code)) return t('updateUnavailable');
  if (/host|manager|install|activation|build/.test(code)) return t('updateErrorHost');
  if (code === 'update-outcome-unknown') return t('updateUnknownOutcome');
  return t('updateErrorGeneric');
}
export function npmUpdateTarball(version: string, current: string): string | undefined {
  if (!stableVersionParts(version) || !isNewerVersion(version, current)) return;
  return `https://registry.npmjs.org/${PACKAGE_NAME}/-/dsh-archive-delete-${version}.tgz`;
}
function NpmRecovery({ data, t }: { data: UpdateOverview; t: T }) {
  const [version, setVersion] = useState('');
  const inputId = useId();
  const tarball = npmUpdateTarball(version, data.currentVersion);
  const now = Date.now();
  const retryAt = data.code === 'update-rate-limited' ? data.nextCheckAt
    : data.checkedAt !== undefined && data.checkedAt <= now ? data.checkedAt + MANUAL_CHECK_INTERVAL_MS : undefined;
  const [expired, setExpired] = useState<number>();
  useEffect(() => {
    if (retryAt === undefined || retryAt <= Date.now()) return;
    const timer = setTimeout(() => setExpired(retryAt), retryAt - Date.now());
    return () => clearTimeout(timer);
  }, [retryAt]);
  return <div className="dad-update-npm">
    {retryAt !== undefined && retryAt > now && expired !== retryAt &&
      <p>{t('updateManualRetryAt', { time: formatTimestamp(retryAt, t) })}</p>}
    <a href={`https://www.npmjs.com/package/${PACKAGE_NAME}`} target="_blank" rel="noreferrer">{t('updateNpmVersions', { name: PACKAGE_NAME })}</a>
    <p>{t('updateNpmGuide', { host: data.hostVersion })}</p>
    <label htmlFor={inputId}>{t('updateNpmVersion')}</label>
    <input id={inputId} type="text" value={version} maxLength={64} spellCheck={false} autoComplete="off"
      aria-invalid={Boolean(version && !tarball)} aria-describedby={version && !tarball ? `${inputId}-hint` : undefined}
      onChange={event => setVersion(event.currentTarget.value)} />
    {version && !tarball && <p id={`${inputId}-hint`}>{t('updateNpmInvalid', { version: data.currentVersion })}</p>}
    {tarball && <a href={tarball} target="_blank" rel="noreferrer">{t('updateNpmDownload', { version })}</a>}
  </div>;
}
export function UpdateCard({ controller, Button, t, archiveBusy = false }: {
  controller: UpdateClientController; Button: NativePrimitives['Button']; t: T; archiveBusy?: boolean;
}) {
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  const container = useRef<HTMLElement>(null);
  const reviewTitle = useId();
  const previousReview = useRef<string | null>(null);
  useEffect(() => {
    if (state.reviewId) container.current?.querySelector<HTMLButtonElement>('[data-update-cancel]')?.focus();
    else if (previousReview.current) container.current?.querySelector<HTMLButtonElement>('[data-update-review]')?.focus();
    previousReview.current = state.reviewId;
  }, [state.reviewId]);
  if (!controller.available) return null;
  const data = state.data; const installation = data?.installation;
  const restart = Boolean(data && data.currentVersion !== data.installedVersion) || installation?.status === 'restart-required';
  const installing = state.installing || installation?.status === 'installing';
  const uncertain = state.uncertain || installation?.status === 'unknown';
  const busy = archiveBusy || state.checking || state.installing || state.uncertain;
  const canReview = data?.availability === 'available' && data.canInstall && !state.error && !restart && !uncertain && !installing;
  const terminalAttempt = installation?.status === 'failed' || installation?.status === 'interrupted' ? installation : undefined;
  const lastAttempt = !installing && !restart && !uncertain ? terminalAttempt : undefined;
  const code = state.error ?? (data?.availability === 'error' ? data.code : terminalAttempt ? undefined : installation?.code);
  const installError = Boolean(code && uncertain);
  if (!data && !state.error) return null;
  if (!installing && !uncertain && data?.managedBy && !state.error) {
    return <section className="dad-update" aria-label={t('updateTitle')}>
      <span className="dad-update-version">{`v${data.currentVersion}`}</span>
      <span role="status" className={restart ? 'dad-update-attention' : 'dad-update-status'}>
        {restart ? t('updateRestart') : t(data.managedBy === 'registry' ? 'updateRegistry' : 'updateGit')}
      </span>
    </section>;
  }
  if (code === 'update-source-reload' && !restart && !installing && !uncertain)
    return <p className="dad-update" role="status">{t('updateSourceReload')}</p>;
  if (code && runtimeFailure(code) && !restart && !installing && !uncertain) {
    return <section className="dad-update" aria-label={t('updateTitle')} aria-busy={state.checking}>
      <div className="dad-update-summary">
        <span role="status" className="dad-update-attention">{t('updateRuntime')}</span>
      </div>
      <div className="dad-update-controls">
        <Button size="sm" variant="outline" disabled={state.checking} onClick={() => { void controller.check(true); }}>
          {t(state.checking ? 'updateCheckingCompact' : 'updateRuntimeCheck')}
        </Button>
      </div>
      <details className="dad-update-info"><summary>{t('updateMore')}</summary>
        <div className="dad-update-info-content"><p>{reason(code, t)}</p><code>{code}</code></div>
      </details>
    </section>;
  }
  const showNpmRecovery = data?.availability === 'error' && data.canInstall && !state.error && !busy && !restart && !uncertain && !installing
    && (code === 'update-timeout' || code === 'update-network' || code === 'update-rate-limited');
  const status = installing ? t('updateInstalling') : restart ? t('updateRestart')
    : uncertain ? t('updateUnknownOutcome') : code ? reason(code, t)
    : data?.availability === 'available' ? t('updateAvailable', { version: data.candidate!.version })
    : data?.availability === 'current' ? t('updateCurrentStatus') : data?.availability === 'incompatible' ? t('updateIncompatible')
    : installation?.status === 'installed' ? t('updateDone') : t('updateUnknownStatus');
  const compactStatus = state.checking ? t('updateCheckingCompact') : installing ? t('updateInstallingCompact') : restart ? t('updateRestartCompact')
    : uncertain ? t('updateUncertainCompact')
    : code ? t('updateErrorCompact') : data?.availability === 'available' ? t('updateAvailable', { version: data.candidate!.version })
    : data?.availability === 'current' ? t('updateCurrentCompact') : data?.availability === 'incompatible' ? t('updateIncompatibleCompact')
    : installation?.status === 'installed' ? t('updateDoneCompact') : t('updateUnknownCompact');
  const releaseLink = data?.candidate && <a href={data.candidate.releaseUrl} target="_blank" rel="noreferrer">{t(data.availability === 'error' ? 'updatePreviousRelease' : 'updateRelease')}</a>;
  return <section ref={container} className="dad-update" aria-label={t('updateTitle')} aria-busy={state.installing || state.checking}>
    <div className="dad-update-summary">
      {data ? <div className="dad-update-versions">
        <span className="dad-update-version" aria-label={t('updateCurrent', { version: data.currentVersion })}>v{data.currentVersion}</span>
        {data.currentVersion !== data.installedVersion && <>
          <span aria-hidden="true">→</span>
          <span className="dad-update-version" aria-label={t('updateInstalled', { version: data.installedVersion })}>v{data.installedVersion}</span>
        </>}
      </div> : <span className="dad-update-label">{t('updateTitle')}</span>}
      <span role="status" title={status} className={`dad-update-status${restart || uncertain ? ' dad-update-attention' : ''}`}>{compactStatus}</span>
    </div>
    <div className="dad-update-controls">
      <Button size="sm" variant="outline" aria-label={t(state.uncertain ? 'updateReconcile' : 'updateCheck')} title={t(state.uncertain ? 'updateReconcile' : 'updateCheck')} disabled={state.installing || state.checking} onClick={() => { void controller.check(true); }}>{t(state.checking ? 'updateCheckingCompact' : state.uncertain ? 'updateReconcile' : 'updateCheckCompact')}</Button>
      {canReview && !state.reviewId && <Button size="sm" variant="outline" disabled={busy} data-update-review="" onClick={controller.review}>{t('updateReview')}</Button>}
      {state.uncertain && <Button size="sm" variant="outline" disabled={state.installing || state.checking} onClick={() => { void controller.retry(); }}>{t('updateRetry')}</Button>}
    </div>
    <details className="dad-update-info">
      <summary>{t('updateMore')}</summary>
      <div className="dad-update-info-content">
        {data && <p>{t('updateCurrent', { version: data.currentVersion })}{data.currentVersion !== data.installedVersion && <> · {t('updateInstalled', { version: data.installedVersion })}</>}</p>}
        <p>{status}</p>{!state.reviewId && releaseLink}
        {showNpmRecovery && <NpmRecovery data={data} t={t} />}
        <p>{t('updateAutomatic')}{data?.checkedAt !== undefined && <> {t('updateChecked', { time: formatTimestamp(data.checkedAt, t) })}</>}</p>
        {code && !installError && <p><span>{t('updateDetails')}: </span><code>{code}</code></p>}
        {lastAttempt?.code && <p><span>{t('updateAttemptDetails')}: </span><code>{lastAttempt.code}</code></p>}
      </div>
    </details>
    {lastAttempt && <p className="dad-update-attempt">{t(lastAttempt.status === 'interrupted' ? 'updateInterrupted' : 'updateFailed', { version: lastAttempt.version })}</p>}
    {installError && <div className="dad-update-error" role="alert"><p>{reason(code!, t)}</p><details><summary>{t('updateDetails')}</summary><code>{code}</code></details></div>}
    {state.reviewId && data?.candidate && <div className="dad-update-review" role="group" aria-labelledby={reviewTitle}>
      <div className="dad-update-review-heading">
        <strong id={reviewTitle}>{t('updateConfirmTitle', { version: data.candidate.version })}</strong>{releaseLink}
      </div>
      <details open><summary>{t('updateNotes')}</summary><pre>{data.candidate.notes || t('updateNoNotes')}</pre></details>
      <p className="dad-update-scope">{t('updateScope')}</p>
      <div className="dad-update-actions">
        <Button size="sm" variant="outline" disabled={state.installing} data-update-cancel="" onClick={controller.cancelReview}>{t('updateCancel')}</Button>
        <Button size="sm" variant="primary" disabled={busy || !canReview} onClick={() => { void controller.confirm(); }}>{t('updateConfirm')}</Button>
      </div>
    </div>}
  </section>;
}
export const UPDATE_CSS = `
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
