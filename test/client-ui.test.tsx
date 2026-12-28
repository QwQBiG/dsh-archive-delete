import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createArchiveApi, startClient } from '../src/client.js';
import { ArchiveClientController, ClientTransportError, type ClientState } from '../src/client-state.js';
import { UpdateClientController } from '../src/update-client.js';
import { ArchiveDialogView, PreviewContent, ResultContent, StorageResultContent, en, zh, translator, localizeReason, type NativePrimitives } from '../src/client-ui.js';
import { FILE_KINDS } from '../src/storage-classification.js';
import { ArchiveError, PACKAGE_NAME, SUPPORTED_DSH_VERSION_LABEL, type ArchiveApi, type BatchResult, type Overview, type Preview, type StorageOverview } from '../src/contracts.js';
import { emptyIdleReleaseDiagnostics } from '../src/host-diagnostics.js';

const overview: Overview = {
  support: { supported: true, version: '0.2.1-rc.3', platform: 'darwin' },
  archived: [{ id: 'session-1', title: 'A sample conversation', workspace: 'Sample project', sizeBytes: 1024, descendantCount: 2 }], trash: [], recentResults: [],
};
const preview: Preview = { id: 'preview-1', action: 'trash', expiresAt: Date.now() + 60_000, items: [{ id: 'session-1', sessionId: 'session-1', title: 'A sample conversation', memberIds: ['session-1', 'subagent-1', 'subagent-2'], sizeBytes: 1024, disposition: 'pending' }] };
const result: BatchResult = { operationId: 'request-1', action: 'trash', items: [{ id: 'session-1', title: '<script>not html</script>', status: 'failed', message: 'Target is occupied.' }], counts: { succeeded: 0, pending: 0, skipped: 0, failed: 1 } };
const api: ArchiveApi = { list: async () => overview, preview: async () => preview, execute: async () => result, cancelPending: async () => result };
const viewDefaults = () => ({ sort: 'default' as const, pendingMenuId: null, storage: { workspaceId: '', scanning: false, result: null, error: null, cancelled: false } });

test('archive confirmation focuses on the selected data and does not expose plugin update controls', async () => {
  const controller = new ArchiveClientController(api);
  const updates = new UpdateClientController({ ...api, updates: async () => ({ currentVersion: '0.1.6', installedVersion: '0.1.6', hostVersion: '0.2.1-rc.3', availability: 'current', canInstall: true }),
    installUpdate: async () => { throw new Error('Confirmation must not install updates'); } }, controller);
  await controller.open(); await updates.check();
  for (const language of ['en', 'zh'] as const) {
    const props = { controller, updates, primitives, t: translator(language) };
    const ordinary = renderToStaticMarkup(<ArchiveDialogView {...props} state={controller.getSnapshot()} />);
    assert.ok(ordinary.includes('dad-update'), 'normal management retains compact update access');
    const confirmation = renderToStaticMarkup(<ArchiveDialogView {...props} state={{ ...controller.getSnapshot(), preview }} />);
    assert.ok(!confirmation.includes('dad-update'));
    assert.ok(confirmation.includes('A sample conversation'));
    assert.ok(confirmation.includes(translator(language)('confirmTrash')));
  }
  updates.dispose(); controller.dispose();
});
function storageResult(): StorageOverview {
  const counters = { entries: 3, files: 2, directories: 1, symlinks: 1, unreadable: 0, changed: 0, unsupported: 0, crossDevice: 0, depthLimit: 0, duplicateHardlinks: 0, duplicatePaths: 0, identityUnknown: 1, excluded: 0 };
  return { metric: 'logical-file-bytes', scope: 'workspace', workspaceId: 'project-1', workspaces: [{ id: 'project-1', title: 'A sample project' }], startedAt: 100, finishedAt: 120, durationMs: 20,
    complete: false, fileBytes: 2048, referencedBytes: 4096, fileCount: 2, uniqueFileCount: 1, duplicateHardlinks: 1, duplicatePaths: 0, identityUnknown: 1,
    categories: [{ id: 'workspace', kind: 'workspace', label: 'A sample project', readOnly: true, status: 'partial', fileBytes: 2048, referencedBytes: 4096, fileCount: 2, uniqueFileCount: 1, counters,
      issues: [{ code: 'time-budget' }, { code: 'link-skipped', relativePath: 'linked-folder' }], overlaps: ['unavailable'], largestFiles: [{ relativePath: 'output/ai-generated-cache.tmp', sizeBytes: 2048, source: 'unknown' }], directories: [{ relativePath: 'output', fileBytes: 4096, fileCount: 2 }] },
    { id: 'unavailable', kind: 'attachment-cache', readOnly: true, status: 'unavailable', fileBytes: null, referencedBytes: null, fileCount: 0, uniqueFileCount: 0, counters: { ...counters, entries: 0, files: 0, symlinks: 0, identityUnknown: 0 }, issues: [{ code: 'root-unresolved' }], overlaps: ['workspace'], largestFiles: [], directories: [] }] };
}
const primitives: NativePrimitives = {
  Button: ({ children, variant: _variant, size: _size, icon, ...props }) => <button {...props}>{icon}{children}</button>,
  Checkbox: ({ checked, onChange, label, disabled }) => <label><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} disabled={disabled} />{label}</label>,
  Modal: ({ open, onClose, title, closeLabel, description, children, footer }) => !open ? null : <div role="dialog" aria-modal="true" aria-label={title}><h2>{title}</h2><button aria-label={closeLabel} onClick={onClose} /><p>{description}</p>{children}<footer>{footer}</footer></div>,
};

test('English and Chinese dictionaries have identical keys and template fields', () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort());
  for (const key of Object.keys(en) as Array<keyof typeof en>) {
    assert.deepEqual([...en[key].matchAll(/\{([^}]+)\}/g)].map((item) => item[1]).sort(), [...zh[key].matchAll(/\{([^}]+)\}/g)].map((item) => item[1]).sort(), key);
  }
});

test('pending menu targets give the matching row the dialog focus marker and keep its checkbox clear', async () => {
  const archived = ['First workspace', 'Second workspace'].map((workspace, index) => ({
    ...overview.archived[0]!, id: `pending-${index}`, title: 'Duplicate title', workspace, pending: true,
  }));
  const controller = new ArchiveClientController({ ...api, list: async () => ({ ...overview, archived }) });
  await controller.open('pending-1');
  for (const language of ['en', 'zh'] as const) {
    const t = translator(language);
    const html = renderToStaticMarkup(<ArchiveDialogView state={controller.getSnapshot()} controller={controller} primitives={primitives} t={t} />);
    const rows = html.split('<div class="dad-row"');
    assert.equal(rows.length, 3);
    assert.equal(html.match(/data-modal-autofocus/g)?.length, 1);
    assert.ok(!rows[1]!.includes('data-menu-target'));
    const target = rows[2]!;
    assert.match(target, /data-selected="false" data-pending="true" data-menu-target="true"/);
    assert.match(target, /<input type="checkbox" disabled=""/);
    assert.ok(target.includes('Second workspace'));
    assert.ok(target.includes(`data-modal-autofocus="" aria-label="${t('reviewPending')} · Duplicate title"`));
    const description = target.match(/aria-describedby="([^"]+)"/)?.[1];
    assert.ok(description && target.includes(`id="${description}"`));
  }
  controller.dispose();
});

test('storage tab has three keyboard-addressable tabs, explicit scan controls and no archive mutation buttons', async () => {
  const current = { ...overview, storageWorkspaces: storageResult().workspaces.map(item => ({ ...item, mainDirectoryOnly: true })) };
  let scans = 0;
  const controller = new ArchiveClientController({ ...api, list: async () => current, storage: async () => { scans++; return storageResult(); } });
  await controller.open(); controller.setTab('storage');
  for (const language of ['en', 'zh'] as const) {
    const html = renderToStaticMarkup(<ArchiveDialogView state={controller.getSnapshot()} controller={controller} primitives={primitives} t={translator(language)} />);
    const t = translator(language);
    assert.equal((html.match(/role="tab"/g) ?? []).length, 3);
    assert.ok(html.includes(t('storage')));
    assert.ok(html.includes(`aria-label="${t('storageHostScan')}"`));
    assert.ok(html.includes(`aria-label="${t('storageWorkspaceScan')}"`));
    assert.ok(html.includes(t('storageRefreshWorkspaces')));
    assert.ok(html.includes(t('storageMainDirectory', { name: 'A sample project' })));
    assert.ok(html.includes(t('storageEmptyHint')));
    assert.match(html, /disabled=""[^>]*>[^<]*<\/button>/);
    assert.ok(!html.includes(t('moveSelected')));
    assert.ok(!html.includes(t('purgeSelected')));
    assert.ok(!html.includes(t('restoreSelected')));
    assert.ok(!html.includes('type="checkbox"'));
    assert.match(html, /role="tabpanel"/);
  }
  assert.equal(scans, 0);
  controller.dispose();
});

test('storage refusals explain the available next step in either language', async () => {
  const controller = new ArchiveClientController({ ...api, storage: async () => storageResult() });
  await controller.open(); controller.setTab('storage');
  const reasons = { 'scan-busy': 'storageReasonBusy', 'scan-closed': 'storageReasonClosed',
    'workspace-changed': 'storageReasonWorkspaceChanged', 'workspace-not-found': 'storageReasonWorkspaceMissing', 'unsafe-workspace': 'storageReasonUnsafeWorkspace' } as const;
  for (const language of ['en', 'zh'] as const) for (const [code, key] of Object.entries(reasons)) {
    const state = controller.getSnapshot();
    const html = renderToStaticMarkup(<ArchiveDialogView state={{ ...state, storage: { ...state.storage, error: { code, message: 'English host diagnostic', uncertain: false } } }} controller={controller} primitives={primitives} t={translator(language)} />);
    assert.ok(html.includes(translator(language)(key)));
    assert.ok(!html.includes('English host diagnostic'));
  }
  controller.dispose();
});

test('partial storage reports retain unknown bytes and scan notes without per-file origin warnings or cleanup actions', () => {
  for (const language of ['en', 'zh'] as const) {
    const t = translator(language);
    const html = renderToStaticMarkup(<StorageResultContent result={storageResult()} t={t} />);
    assert.ok(html.includes(t('storageMeasured')));
    assert.ok(html.includes('2.0 KiB'));
    assert.ok(html.includes('4.0 KiB'));
    assert.ok(html.includes(t('storagePartial')));
    assert.ok(html.includes(t('storageIssueTime')));
    assert.ok(html.includes(t('storageIssueLink')));
    assert.ok(!html.includes(t('storageSource')));
    assert.ok(html.includes(t('storageProvenance')));
    assert.ok(html.includes(t('storageMetric')));
    assert.ok(html.includes(t('storageOverlap')));
    assert.ok(html.includes(t('storageIdentity', { n: 1 })));
    assert.ok(html.includes('output/ai-generated-cache.tmp'));
    assert.ok(html.includes(t('storageCategoryAttachmentCache')));
    assert.match(html, new RegExp(`${t('storageUnknown')}<\/span>`));
    assert.ok(!html.includes('<button'));
    assert.ok(!html.includes('0 B'));
    assert.ok(!html.includes('/Users/'));
    assert.ok(!html.includes(t('storageFiles', { unique: 2, paths: 2 })), 'folder aliases must not be labelled unique files');
    assert.match(html, /<time dateTime="1970-01-01T00:00:00\.120Z"/);
  }
  const unknown = { ...storageResult(), fileBytes: 0, categories: [storageResult().categories[1]!] };
  const html = renderToStaticMarkup(<StorageResultContent result={unknown} t={translator('en')} />);
  assert.match(html, /dad-storage-size">Unknown<\/strong>/);
  assert.ok(!html.includes('0 B'));
});

test('archive and trash size sort controls render native selects in either language', async () => {
  const controller = new ArchiveClientController({ ...api, list: async () => ({ ...overview, trash: [
    { id: 'trash-1', sessionId: 'session-2', title: 'Trashed conversation', sizeBytes: 512, memberCount: 1, trashedAt: 1000 },
  ] }) });
  await controller.open(); controller.setSort('size-desc');
  for (const tab of ['archived', 'trash'] as const) {
    controller.setTab(tab);
    for (const language of ['en', 'zh'] as const) {
      const html = renderToStaticMarkup(<ArchiveDialogView state={controller.getSnapshot()} controller={controller} primitives={primitives} t={translator(language)} />);
      assert.ok(html.includes(translator(language)('sortSize')));
      assert.match(html, /<option value="size-desc" selected=""/);
    }
  }
  controller.dispose();
});

test('storage API sends only registered IDs to the gateway and forwards cancellation', async () => {
  const sent: Array<{ url: string; init: RequestInit }> = [];
  const transport: typeof fetch = async (url, init) => { sent.push({ url: String(url), init: init! }); return new Response(JSON.stringify({ ok: true, value: storageResult() }), { status: 200 }); };
  const abort = new AbortController();
  const returned = await createArchiveApi(transport, 'https://example.test/dsh/').storage!('project-1', abort.signal);
  assert.equal(returned.categories[1]!.fileBytes, null);
  assert.equal(sent[0]!.url, 'https://example.test/dsh/api/dsh-archive-delete');
  assert.equal(sent[0]!.init.credentials, 'same-origin');
  assert.ok(sent[0]!.init.signal instanceof AbortSignal);
  assert.equal(sent[0]!.init.signal.aborted, false);
  assert.deepEqual(JSON.parse(String(sent[0]!.init.body)), { action: 'storage', workspaceId: 'project-1' });
  assert.ok(!String(sent[0]!.init.body).includes('path'));
});

test('storage API refuses invalid byte counts, writable categories, absolute paths and invented file provenance', async () => {
  const valid = storageResult();
  const category = valid.categories[0]!;
  for (const invalid of [
    { ...valid, fileBytes: -1 },
    { ...valid, categories: [{ ...category, readOnly: false }] },
    { ...valid, categories: [{ ...category, largestFiles: [{ ...category.largestFiles[0]!, relativePath: '/Users/private.txt' }] }] },
    { ...valid, categories: [{ ...category, directories: [{ relativePath: '../escape', fileBytes: 2, fileCount: 1 }] }] },
    { ...valid, categories: [{ ...category, largestFiles: [{ ...category.largestFiles[0]!, source: 'ai-generated' }] }] },
  ]) {
    const transport: typeof fetch = async () => new Response(JSON.stringify({ ok: true, value: invalid }), { status: 200 });
    await assert.rejects(createArchiveApi(transport, 'https://example.test/').storage!('project-1'), ClientTransportError);
  }
});

test('version diagnostics let users keep a pinned host with either current or legacy responses', () => {
  for (const diagnostic of [
    { reasonCode: 'host-version' },
    { reason: 'DSH Desktop 0.2.1-rc.3 is required; the current runtime is 0.2.1-rc.2. Update DSH Desktop to the required version, then restart this plugin.' },
  ]) {
    const state: ClientState = { ...viewDefaults(), open: true, tab: 'archived', page: 0, overview: { ...overview, support: {
      supported: false, version: '0.2.1-rc.2', platform: 'win32', ...diagnostic,
    } }, selected: [], loading: false, busy: false, preview: null, result: null, error: null, uncertainRequest: false };
    for (const language of ['en', 'zh'] as const) {
      const html = renderToStaticMarkup(<ArchiveDialogView state={state} controller={new ArchiveClientController(api)} primitives={primitives} t={translator(language)} />);
      assert.equal(html.split('0.2.1-rc.2').length, 2);
      assert.equal(html.split(SUPPORTED_DSH_VERSION_LABEL).length, 2);
      assert.ok(html.includes(language === 'en' ? 'compatible plugin release' : '兼容的插件版本'));
      assert.doesNotMatch(html, /Update DSH Desktop|请将 DSH 桌面端更新至/);
      assert.match(html, /disabled=""/);
    }
  }
});

test('confirmation explains descendants, delayed movement, and retained data in both languages', () => {
  for (const language of ['en', 'zh'] as const) {
    const html = renderToStaticMarkup(<PreviewContent preview={preview} t={translator(language)} />);
    assert.match(html, /A sample conversation/);
    assert.match(html, /3/);
    assert.ok(html.includes(translator(language)('previewPendingHint')));
    assert.ok(html.includes(language === 'en' ? 'Shared attachments' : '共享附件'));
    assert.ok(html.includes(language === 'en' ? 'project files' : '项目文件'));
  }
});

test('pending rows expose explicit cancellation-and-review while staying outside bulk selection', async () => {
  const current: Overview = { ...overview, archived: [{ ...overview.archived[0]!, pending: true }] };
  const controller = new ArchiveClientController({ ...api, list: async () => current });
  await controller.open(); controller.selectAll(true);
  assert.deepEqual(controller.getSnapshot().selected, []);
  for (const language of ['en', 'zh'] as const) {
    const html = renderToStaticMarkup(<ArchiveDialogView state={controller.getSnapshot()} controller={controller} primitives={primitives} t={translator(language)} />);
    assert.ok(html.includes(language === 'en' ? 'Cancel waiting and review' : '取消等待并重新核对'));
    assert.ok(html.includes(language === 'en' ? 'Cancel pending move' : '取消待处理'));
    assert.match(html, /<label><input[^>]*disabled=""[^>]*\/>A sample conversation<\/label>/);
    assert.ok(html.includes(translator(language)('pendingHint')));
  }
  controller.dispose();
});

test('known host refusal reasons are localized while unfamiliar diagnostics retain their fallback', () => {
  for (const locale of ['en', 'zh'] as const) {
    const t = translator(locale);
    assert.equal(localizeReason('side-conversation', 'Host detail', t), t('reasonSide'));
  }
  assert.equal(localizeReason('active', 'English host detail', translator('zh')), zh.reasonActive);
  assert.equal(localizeReason('source-changed', 'English host detail', translator('zh')), zh.reasonChanged);
  assert.equal(localizeReason('ambiguous-lifecycle', 'English host detail', translator('zh')), zh.reasonLifecycle);
  assert.equal(localizeReason('release-failed', 'English host detail', translator('zh')), zh.reasonRelease);
  assert.equal(localizeReason('unknown-future-code', 'Future host detail', translator('zh')), 'Future host detail');
  const state: ClientState = { ...viewDefaults(), open: true, tab: 'archived', page: 0, overview: { ...overview, support: { supported: false, version: 'unknown', platform: 'darwin', reason: 'Archive storage could not be initialized. Check the host diagnostics, then reload the plugin.' } }, selected: [], loading: false, busy: false, preview: null, result: null, error: null, uncertainRequest: false };
  const html = renderToStaticMarkup(<ArchiveDialogView state={state} controller={new ArchiveClientController(api)} primitives={primitives} t={translator('zh')} />);
  assert.ok(html.includes(zh.reasonInitialization));
  assert.ok(!html.includes('Archive storage could not be initialized'));
});

test('result rows escape host text and expose only failed-item retry controls', () => {
  const html = renderToStaticMarkup(<ResultContent result={result} t={translator('en')} retry={() => {}} disabled={false} Button={primitives.Button} />);
  assert.ok(html.includes('&lt;script&gt;not html&lt;/script&gt;'));
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('Review and retry'));
  assert.ok(html.includes('0 succeeded'));
  assert.match(html, /<details[^>]*open=""/);
});

test('successful result details stay compact and page controls expose only current-page records', async () => {
  const completed = { ...result, items: [{ ...result.items[0]!, status: 'moved' as const }], counts: { succeeded: 1, pending: 0, skipped: 0, failed: 0 } };
  const resultHtml = renderToStaticMarkup(<ResultContent result={completed} t={translator('en')} retry={() => {}} disabled={false} Button={primitives.Button} />);
  assert.ok(!resultHtml.includes('open=""'));
  const many: Overview = { ...overview, archived: Array.from({ length: 101 }, (_, i) => ({ id: `s-${i}`, title: `Title ${i}`, workspace: 'QA', sizeBytes: 10, descendantCount: 0 })) };
  const controller = new ArchiveClientController({ ...api, list: async () => many });
  await controller.open(); controller.setPage(1); controller.selectAll(true);
  const html = renderToStaticMarkup(<ArchiveDialogView state={controller.getSnapshot()} controller={controller} primitives={primitives} t={translator('en')} />);
  assert.ok(html.includes('Page 2 of 2'));
  assert.ok(html.includes('Title 100'));
  assert.ok(!html.includes('Title 99'));
  assert.ok(html.includes('data-selected="true"'));
  assert.ok(html.includes('Select this page (1)'));
});

test('selection size tracks eligible rows on this page and distinguishes archive estimates from measured trash entries', async () => {
  const archived = Array.from({ length: 101 }, (_, index) => ({
    ...overview.archived[0]!, id: `s-${index}`, sizeBytes: index === 100 ? 1024 : 8,
    pending: index === 99,
  }));
  const trash = [
    { id: 't1', sessionId: 'a', title: 'First', sizeBytes: 1024, memberCount: 2, trashedAt: 10 },
    { id: 't2', sessionId: 'b', title: 'Second', sizeBytes: 512, memberCount: 1, trashedAt: 11 },
  ];
  const controller = new ArchiveClientController({ ...api, list: async () => ({ ...overview, archived, trash }) });
  await controller.open();
  for (const language of ['en', 'zh'] as const) {
    const t = translator(language);
    const render = () => renderToStaticMarkup(<ArchiveDialogView state={controller.getSnapshot()} controller={controller} primitives={primitives} t={t} />);
    const footer = () => render().split('<footer>')[1]!;
    controller.setTab('archived');
    controller.selectAll(true);
    assert.ok(footer().includes(t('selected', { n: 99 })));
    assert.ok(footer().includes(t('estimatedSize', { size: '792 B' })));
    assert.ok(render().includes(t('selectPage', { n: 99 })));
    assert.ok(render().includes(t('clearSelection')));
    controller.setPage(1);
    assert.ok(footer().includes(t('selected', { n: 0 })));
    assert.ok(!render().includes(t('clearSelection')));
    controller.selectAll(true);
    assert.ok(footer().includes(t('estimatedSize', { size: '1.0 KiB' })));
    controller.setTab('trash');
    controller.selectAll(true);
    assert.ok(footer().includes(t('selected', { n: 2 })));
    assert.ok(footer().includes('1.5 KiB'));
    assert.ok(!footer().includes(t('estimatedSize', { size: '1.5 KiB' })));
  }
  controller.dispose();
});

test('a protected preview shows the reason without presenting an unmeasured group as zero bytes', () => {
  for (const language of ['en', 'zh'] as const) {
    const t = translator(language);
    const item = { ...preview.items[0]!, memberIds: [], sizeBytes: 0, disposition: 'blocked' as const, code: 'busy', message: 'In use' };
    const html = renderToStaticMarkup(<PreviewContent preview={{ ...preview, items: [item] }} t={t} />);
    assert.ok(html.includes(t('reasonBusy')));
    assert.ok(!html.includes(t('previewSize')));
    assert.ok(!html.includes('0 B'));
    const ready = renderToStaticMarkup(<PreviewContent preview={{ ...preview, items: [{ ...item, disposition: 'ready' }] }} t={t} />);
    assert.ok(ready.includes(t('previewSize')));
    assert.ok(ready.includes('0 B'));
  }
});

test('unsupported hosts retain a readable interface while mutation controls are disabled', () => {
  const state: ClientState = {
    ...viewDefaults(),
    open: true, tab: 'archived', page: 0, overview: { ...overview, support: { supported: false, version: 'unsupported', platform: 'other', reason: 'Unsupported host.' } },
    selected: ['session-1'], loading: false, busy: false, preview: null, result: null, error: null, uncertainRequest: false,
  };
  const html = renderToStaticMarkup(<ArchiveDialogView state={state} controller={new ArchiveClientController(api)} primitives={primitives} t={translator('en')} />);
  assert.ok(html.includes('Data operations are unavailable'));
  const moveButton = html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g)?.find(button => button.endsWith(`${en.moveSelected}</button>`));
  assert.ok(moveButton);
  assert.match(moveButton, /<button[^>]*disabled=""/);
  assert.match(moveButton, /<svg[^>]*aria-hidden="true"/);
  assert.ok(html.includes('role="tablist"'));
  assert.ok(html.includes('role="tabpanel"'));
});

test('API calls preserve the deployment prefix and send IDs only through the authenticated gateway', async () => {
  const sent: Array<{ url: string; init: RequestInit }> = [];
  const transport: typeof fetch = async (url, init) => {
    sent.push({ url: String(url), init: init! });
    return new Response(JSON.stringify({ ok: true, value: preview }), { status: 200 });
  };
  await createArchiveApi(transport, 'https://example.test/dsh/').preview('trash', ['session-1']);
  assert.equal(sent[0]?.url, 'https://example.test/dsh/api/dsh-archive-delete');
  assert.equal(sent[0]?.init.credentials, 'same-origin');
  assert.deepEqual(JSON.parse(String(sent[0]?.init.body)), { action: 'preview', operation: 'trash', ids: ['session-1'] });
});

test('API distinguishes known host refusals from unknown transport outcomes', async () => {
  const known: typeof fetch = async () => new Response(JSON.stringify({ ok: false, error: { code: 'busy', message: 'Still running.' } }), { status: 409 });
  await assert.rejects(createArchiveApi(known, 'dsh-app://app/').execute('preview-1', 'request-1'), (error) => error instanceof ArchiveError && error.code === 'busy');
  const malformed: typeof fetch = async () => new Response('<html>not a response</html>', { status: 502 });
  await assert.rejects(createArchiveApi(malformed, 'dsh-app://app/').execute('preview-1', 'request-1'), ClientTransportError);
});

test('client registers native slots and disposes every contribution without a network request', () => {
  const registrations: Array<{ options: { name: string; key?: string; id?: string }; component: React.ComponentType<unknown> }> = [];
  const effects: Array<() => void> = [];
  let disposedSlots = 0;
  let reads = 0;
  const plugin = startClient(() => ({
    ...primitives,
    MenuItemButton: ({ icon, children }: { icon?: React.ReactNode; children: React.ReactNode }) => <button role="menuitem">{icon}{children}</button>,
    IconTrashOutlineRegular: () => <svg aria-hidden="true" data-host-icon="trash" />,
  }), () => ({ ...api, list: async () => { reads++; return overview; } }));
  const context = {
    locale: { register: () => () => {} },
    workspaces: { list: { getSnapshot: () => ({ archivedSessionIds: ['session-1'] }), subscribe: () => () => {} } },
    slots: {
      inject: (_name: string, run: () => (() => void) | void) => { const stop = run(); return () => { stop?.(); }; },
      register: <P,>(options: { name: string; key?: string; id?: string }, component: React.ComponentType<P>) => { registrations.push({ options, component: component as React.ComponentType<unknown> }); return () => { disposedSlots++; }; },
    },
    effect: (run: () => (() => void)) => { effects.push(run()); },
  };
  plugin.apply(context);
  assert.deepEqual(registrations.map((item) => item.options.name), ['sidebar.workspaces.session.menu.item', 'shell.overlay', 'plugins.bundle.config']);
  assert.equal(registrations[2]?.options.key, PACKAGE_NAME);
  const menuProps = { sessionId: 'session-1', displayTitle: 'Archived session', useMenuOpenState: () => [true, () => {}] as const, t: translator('en') };
  const MenuItem = registrations[0]!.component as React.ComponentType<typeof menuProps>;
  for (const language of ['en', 'zh'] as const) {
    const t = translator(language);
    const markup = renderToStaticMarkup(<MenuItem {...menuProps} t={t} />);
    assert.ok(markup.includes(`<svg aria-hidden="true" data-host-icon="trash"></svg>${t('menuTrash')}`));
  }
  assert.equal(renderToStaticMarkup(<MenuItem {...menuProps} sessionId="active-session" />), '');
  assert.equal(reads, 0);
  for (const dispose of effects.reverse()) dispose();
  assert.equal(disposedSlots, 3);
});

test('gateway rejects malformed optional diagnostics before they can reach React', async () => {
  const send = (value: unknown) => createArchiveApi(async () => new Response(JSON.stringify({ ok: true, value })), 'https://example.test/');
  const badText = [{ text: 'object' }, ['array'], 12, true, null];
  for (const field of ['code', 'message']) for (const bad of badText) {
    const item = { ...preview.items[0]!, [field]: bad };
    await assert.rejects(send({ ...preview, items: [item] }).preview('trash', ['session-1']), ClientTransportError);
    const outcome = { ...result.items[0]!, [field]: bad };
    await assert.rejects(send({ ...result, items: [outcome] }).execute('preview-1', 'request-1'), ClientTransportError);
    await assert.rejects(send({ ...overview, recentResults: [{ ...result, items: [outcome] }] }).list(), ClientTransportError);
  }
  for (const invalid of [
    { ...overview, support: { ...overview.support, reason: {} } },
    { ...overview, archived: [{ ...overview.archived[0]!, pendingReason: {} }] },
    { ...overview, archived: [{ ...overview.archived[0]!, pending: 'true' }] },
    { ...overview, issues: [{ scope: 'archive', code: 'invalid-session', message: {} }] },
    { ...overview, issues: [{ scope: 'disk', code: 'invalid-session', message: 'bad' }] },
  ]) await assert.rejects(send(invalid).list(), ClientTransportError);
  assert.equal((await send(preview).preview('trash', ['session-1'])).id, preview.id);
});

test('live capability status is compact, localized and separate from confirmation', async () => {
  for (const status of ['available', 'unavailable', 'unverified'] as const) {
    const diagnostic = { ...emptyIdleReleaseDiagnostics(), status, ...(status === 'unavailable' ? { reasonCode: 'factory-identity' as const } : {}) };
    if (status === 'available') { diagnostic.checks.forEach(check => { check.status = 'pass'; }); diagnostic.counts.loadedSessions = 1; }
    if (status === 'unavailable') diagnostic.checks.find(check => check.code === 'factory-identity')!.status = 'fail';
    const current = { ...overview, support: { ...overview.support, idleRelease: diagnostic } };
    const controller = new ArchiveClientController({ ...api, list: async () => current });
    await controller.open();
    for (const language of ['en', 'zh'] as const) {
      const t = translator(language);
      const props = { controller, primitives, t };
      const html = renderToStaticMarkup(<ArchiveDialogView {...props} state={controller.getSnapshot()} />);
      assert.ok(html.includes(t(status === 'available' ? 'idleAvailable' : status === 'unavailable' ? 'idleUnavailable' : 'idleUnverified')));
      assert.match(html, /<details class="dad-info dad-help"><summary>/);
      assert.ok(html.indexOf('dad-capability') > html.indexOf('dad-help'));
      assert.ok(html.indexOf('dad-tabs') < html.indexOf('dad-capability'));
      if (status === 'unavailable') assert.ok(html.includes(language === 'zh' ? '代理循环与工厂的运行时身份不一致' : 'share a verifiable runtime'));
      else assert.ok(!html.includes(language === 'zh' ? '身份不一致' : 'do not share'));
      const confirmation = renderToStaticMarkup(<ArchiveDialogView {...props} state={{ ...controller.getSnapshot(), preview }} />);
      assert.ok(!confirmation.includes('dad-capability'));
    }
    controller.dispose();
  }
});

test('empty, disabled trash keeps deletion history reachable in one disclosure', async () => {
  const entry = { entryId: 'a6a57567-ae5f-473e-a02d-bb1d3a6fe0ae', sessionId: '<private-id>', titleHash: 'f'.repeat(64), sizeBytes: 2048, memberCount: 2, purgedAt: 1000 };
  const controller = new ArchiveClientController({ ...api, list: async () => ({ ...overview, archived: [], support: { ...overview.support, supported: false }, purgeHistory: [entry] }) });
  await controller.open();
  const archived = renderToStaticMarkup(<ArchiveDialogView state={controller.getSnapshot()} controller={controller} primitives={primitives} t={translator('en')} />);
  assert.ok(!archived.includes('dad-purge-history'));
  controller.setTab('trash');
  for (const language of ['en', 'zh'] as const) {
    const html = renderToStaticMarkup(<ArchiveDialogView state={controller.getSnapshot()} controller={controller} primitives={primitives} t={translator(language)} />);
    const t = translator(language);
    assert.ok(html.includes(t('unsupported')));
    assert.ok(html.includes(t('noTrash')));
    assert.ok(html.includes(t('purgeHistory', { n: 1 })));
    assert.ok(!html.includes(t('selectAll', { n: 0 })));
    assert.ok(html.includes('&lt;private-id&gt;')); assert.ok(!html.includes('<private-id>'));
    assert.ok(!html.includes(entry.titleHash));
    assert.ok(html.includes('1970-01-01T00:00:01.000Z'));
    const start = html.indexOf('<details class="dad-results dad-purge-history"');
    const history = html.slice(start, html.indexOf('</details>', start));
    assert.ok(!history.includes('<button'));
  }
  controller.dispose();
});

test('gateway validates optional live probes and bounded deletion history while accepting earlier hosts', async () => {
  const send = (value: unknown) => createArchiveApi(async () => new Response(JSON.stringify({ ok: true, value })), 'https://example.test/');
  const probe = emptyIdleReleaseDiagnostics();
  const entry = { entryId: 'a6a57567-ae5f-473e-a02d-bb1d3a6fe0ae', sessionId: 'deleted', titleHash: 'f'.repeat(64), sizeBytes: 2048, memberCount: 1, purgedAt: 1000 };
  assert.equal((await send(overview).list()).support.idleRelease, undefined);
  assert.deepEqual((await send({ ...overview, support: { ...overview.support, idleRelease: probe }, purgeHistory: [entry] }).list()).purgeHistory, [entry]);
  for (const bad of [null, { ...probe, status: 'ready' }, { ...probe, reasonCode: 1 }, { ...probe, checks: [{ code: 'not-a-probe', status: 'pass' }] }, { ...probe, checks: [probe.checks[0], probe.checks[0]] }, { ...probe, counts: { ...probe.counts, fibers: -1 } }]) {
    await assert.rejects(send({ ...overview, support: { ...overview.support, idleRelease: bad } }).list(), ClientTransportError);
  }
  for (const bad of [null, [entry, entry], Array(201).fill(entry), [{ ...entry, titleHash: 'plaintext' }], [{ ...entry, sizeBytes: -1 }], [{ ...entry, memberCount: 0 }], [{ ...entry, requestId: {} }]]) {
    await assert.rejects(send({ ...overview, purgeHistory: bad }).list(), ClientTransportError);
  }
});

test('diagnostic warnings preserve healthy list controls and localize known corruption and transport errors', async () => {
  const current = { ...overview, issues: [{ scope: 'archive' as const, id: 'bad-record', code: 'invalid-session', message: 'raw host diagnostic' }] };
  const controller = new ArchiveClientController({ ...api, list: async () => current }); await controller.open();
  for (const language of ['en', 'zh'] as const) {
    const t = translator(language);
    const html = renderToStaticMarkup(<ArchiveDialogView state={controller.getSnapshot()} controller={controller} primitives={primitives} t={t} />);
    assert.ok(html.includes(t('dataIssues', { n: 1 })));
    assert.ok(html.includes('bad-record'));
    assert.ok(html.includes(t('reasonDamaged')));
    assert.ok(!html.includes('raw host diagnostic'));
    assert.ok(html.includes('A sample conversation'));
    assert.ok(html.includes(t('moveSelected')));
    assert.equal(localizeReason('request-failed', 'Hardcoded English transport diagnostic', t), t('reasonTransport'));
  }
  controller.dispose();
});

test('a new failure stays visible above the list while an earlier result stays inside help', async () => {
  const controller = new ArchiveClientController({ ...api, list: async () => ({ ...overview, recentResults: [result] }) });
  await controller.open();
  const props = { controller, primitives, t: translator('en') };
  const state = controller.getSnapshot();
  const historical = renderToStaticMarkup(<ArchiveDialogView {...props} state={state} />);
  assert.ok(historical.indexOf('dad-list-heading') < historical.indexOf('dad-help'));
  assert.ok(historical.indexOf('dad-help') < historical.indexOf('dad-results'));
  assert.match(historical, /<details class="dad-results" aria-label="Latest result">/);
  const current = renderToStaticMarkup(<ArchiveDialogView {...props} state={{ ...state, result }} />);
  assert.ok(current.indexOf('dad-results') < current.indexOf('dad-list-heading'));
  assert.match(current, /<details class="dad-results" aria-label="Latest result" open=""/);
  controller.dispose();
});

test('confirmation separates eligible and protected targets and visibly marks permanent deletion', async () => {
  const controller = new ArchiveClientController(api); await controller.open();
  const mixed: Preview = { ...preview, action: 'purge', items: [
    { ...preview.items[0]!, disposition: 'ready' },
    { ...preview.items[0]!, id: 'second', disposition: 'pending' },
    { ...preview.items[0]!, id: 'third', disposition: 'blocked' },
  ] };
  for (const language of ['en', 'zh'] as const) {
    const t = translator(language);
    const html = renderToStaticMarkup(<ArchiveDialogView state={{ ...controller.getSnapshot(), preview: mixed }} controller={controller} primitives={primitives} t={t} />);
    for (const key of ['previewReady', 'previewPending', 'previewBlocked'] as const) assert.ok(html.includes(t(key, { n: 1 })));
    assert.match(html, /<dd>2\.0 KiB<\/dd>/);
    assert.match(html, /<dd>6<\/dd>/);
    assert.match(html, /class="dad-danger-confirm"/);
    const expired = renderToStaticMarkup(<ArchiveDialogView state={{ ...controller.getSnapshot(), preview: { ...mixed, expiresAt: 0 } }} controller={controller} primitives={primitives} t={t} />);
    assert.ok(expired.includes(t('previewExpired')));
    assert.match(expired, /class="dad-danger-confirm" disabled=""/);
  }
  controller.dispose();
});

test('scan refresh keeps the previous observation visibly labelled while updating or after failure', async () => {
  const controller = new ArchiveClientController({ ...api, list: async () => ({ ...overview, storageWorkspaces: storageResult().workspaces }), storage: async () => storageResult() });
  await controller.open(); controller.setTab('storage'); controller.setStorageWorkspace('project-1'); await controller.scanStorage('workspace');
  const state = controller.getSnapshot();
  for (const language of ['en', 'zh'] as const) for (const patch of [
    { scanning: true }, { error: { code: 'scan-busy', message: 'raw host diagnostic', uncertain: false } }, { cancelled: true },
  ]) {
    const t = translator(language);
    const html = renderToStaticMarkup(<ArchiveDialogView state={{ ...state, storage: { ...state.storage, ...patch } }} controller={controller} primitives={primitives} t={t} />);
    assert.ok(html.includes(t('storagePrevious')));
    assert.ok(html.includes('2.0 KiB'));
    assert.ok(html.includes(t('storageObserved', { time: new Date(120).toLocaleString(t('dateLocale')), duration: 20 })));
  }
  controller.dispose();
});

test('response enum fields reject array coercions and counters require nonnegative integer numbers', async () => {
  const send = (value: unknown) => createArchiveApi(async () => new Response(JSON.stringify({ ok: true, value })), 'https://example.test/');
  for (const action of [['trash'], ['restore'], ['purge']]) {
    await assert.rejects(send({ ...preview, action }).preview('trash', ['session-1']), ClientTransportError);
    await assert.rejects(send({ ...result, action }).execute('preview-1', 'request-1'), ClientTransportError);
  }
  await assert.rejects(send({ ...preview, items: [{ ...preview.items[0]!, disposition: ['ready'] }] }).preview('trash', ['session-1']), ClientTransportError);
  await assert.rejects(send({ ...result, items: [{ ...result.items[0]!, status: ['failed'] }] }).execute('preview-1', 'request-1'), ClientTransportError);
  await assert.rejects(send({ ...overview, issues: [{ scope: ['archive'], code: 'invalid-session', message: 'Invalid' }] }).list(), ClientTransportError);
  const storage = storageResult();
  await assert.rejects(send({ ...storage, scope: ['host'], workspaceId: undefined }).storage!(), ClientTransportError);
  await assert.rejects(send({ ...storage, categories: [{ ...storage.categories[0]!, status: ['partial'] }] }).storage!('project-1'), ClientTransportError);
  const update = { currentVersion: '0.0.1', installedVersion: '0.0.1', hostVersion: '0.2.1-rc.3', availability: 'current', canInstall: true };
  await assert.rejects(send({ ...update, availability: ['current'] }).updates!(), ClientTransportError);
  await assert.rejects(send({ ...update, installation: { requestId: 'request-1', version: '0.0.2', status: ['installing'] } }).updates!(), ClientTransportError);
  for (const invalid of ['1', -1, 0.5, true, null, {}, [1]]) {
    await assert.rejects(send({ ...result, counts: { ...result.counts, succeeded: invalid } }).execute('preview-1', 'request-1'), ClientTransportError);
    await assert.rejects(send({ ...overview, archived: [{ ...overview.archived[0]!, sizeBytes: invalid }] }).list(), ClientTransportError);
  }
});

test('response identifiers are bounded nonempty strings without nul characters', async () => {
  const send = (value: unknown) => createArchiveApi(async () => new Response(JSON.stringify({ ok: true, value })), 'https://example.test/');
  for (const invalid of ['', '\0', 'x'.repeat(513), ['session-1'], {}]) {
    await assert.rejects(send({ ...overview, archived: [{ ...overview.archived[0]!, id: invalid }] }).list(), ClientTransportError);
    await assert.rejects(send({ ...overview, issues: [{ scope: 'archive', id: invalid, code: 'invalid-session', message: 'Invalid' }] }).list(), ClientTransportError);
    await assert.rejects(send({ ...preview, items: [{ ...preview.items[0]!, sessionId: invalid }] }).preview('trash', ['session-1']), ClientTransportError);
    await assert.rejects(send({ ...preview, items: [{ ...preview.items[0]!, memberIds: [invalid] }] }).preview('trash', ['session-1']), ClientTransportError);
    await assert.rejects(send({ ...storageResult(), workspaces: [{ id: invalid, title: 'Project' }] }).storage!('project-1'), ClientTransportError);
  }
  for (const invalid of ['', '\0', 'x'.repeat(101)]) {
    await assert.rejects(send({ ...preview, id: invalid }).preview('trash', ['session-1']), ClientTransportError);
    await assert.rejects(send({ ...result, operationId: invalid }).execute('preview-1', 'request-1'), ClientTransportError);
  }
});

test('repeated diagnostic occurrences retain their count, details and translated unavailable reason', async () => {
  const issue = { scope: 'archive' as const, id: 'duplicate-record', code: 'invalid-session', message: 'Invalid header' };
  const unavailable = { scope: 'trash' as const, code: 'entry-unavailable', message: 'Raw English unavailable diagnostic' };
  const current = { ...overview, issues: [issue, { ...issue }, unavailable, { ...unavailable }] };
  const controller = new ArchiveClientController({ ...api, list: async () => current }); await controller.open();
  for (const language of ['en', 'zh'] as const) {
    const t = translator(language);
    const html = renderToStaticMarkup(<ArchiveDialogView state={controller.getSnapshot()} controller={controller} primitives={primitives} t={t} />);
    assert.ok(html.includes(t('dataIssues', { n: 4 })));
    assert.equal((html.match(/<code>duplicate-record<\/code>/g) ?? []).length, 2);
    assert.equal((html.match(/<code>entry-unavailable<\/code>/g) ?? []).length, 2);
    assert.ok(!html.includes('Raw English unavailable diagnostic'));
    assert.equal(localizeReason('entry-unavailable', 'Raw English unavailable diagnostic', t), t('reasonDamaged'));
  }
  controller.dispose();
});

function classifiedStorage(): StorageOverview {
  const current = storageResult();
  const kinds = FILE_KINDS.map((kind, index) => ({ kind, fileBytes: (FILE_KINDS.length - index) * 1024, fileCount: 1 }));
  const bytes = kinds.reduce((sum, kind) => sum + kind.fileBytes, 0);
  const category = { ...current.categories[0]!, status: 'complete' as const, fileBytes: bytes, referencedBytes: bytes, fileCount: kinds.length, uniqueFileCount: kinds.length,
    counters: { ...current.categories[0]!.counters, files: kinds.length }, issues: [], overlaps: [], fileKinds: kinds,
    largestFiles: kinds.map((entry, index) => ({ relativePath: `folder-${index}/sample.bin`, sizeBytes: entry.fileBytes, source: 'unknown' as const, kind: entry.kind })),
    directories: [{ relativePath: 'folder-0', fileBytes: kinds[0]!.fileBytes, fileCount: 1 }] };
  return { ...current, complete: true, fileBytes: bytes, referencedBytes: bytes, fileCount: kinds.length, uniqueFileCount: kinds.length,
    duplicateHardlinks: 0, duplicatePaths: 0, identityUnknown: 0, categories: [category] };
}

test('workspace storage highlights recognized file types and large files, with detailed metrics collapsed', () => {
  for (const language of ['en', 'zh'] as const) {
    const t = translator(language); const current = classifiedStorage();
    const html = renderToStaticMarkup(<StorageResultContent result={current} t={t} />);
    assert.ok(html.includes(t('storageTypeBreakdown')));
    for (const key of ['storageKindDependencies', 'storageKindBuild', 'storageKindVersionControl', 'storageKindLogs', 'storageKindMedia', 'storageKindArchives', 'storageKindCode', 'storageKindDocuments', 'storageKindOther'] as const) assert.ok(html.includes(t(key).replaceAll('&', '&amp;')));
    assert.ok(html.includes(t('storageFileCount', { n: 9 })));
    assert.ok(html.indexOf('dad-storage-kinds') < html.indexOf('dad-storage-scan-details'));
    assert.ok(html.includes('folder-0/sample.bin'));
    assert.ok(html.includes('folder-8/sample.bin'));
    assert.equal(html.match(/<details class="dad-info"><summary>/g)?.length, 2);
    assert.match(html, /<details class="dad-storage-scan-details dad-storage-details"><summary>/);
    assert.ok(html.indexOf(t('storageMetric')) > html.indexOf('dad-storage-scan-details'));
    assert.ok(!html.includes(t('storageSource')));
    assert.ok(!html.includes('dad-storage-bar'));
    assert.ok(!html.includes('<button'));
  }
  const zeroFiles = classifiedStorage(); zeroFiles.categories[0]!.fileKinds = [{ kind: 'code', fileBytes: 0, fileCount: 1 }];
  zeroFiles.categories[0]!.fileBytes = 0; zeroFiles.categories[0]!.uniqueFileCount = 1;
  const zeroHtml = renderToStaticMarkup(<StorageResultContent result={zeroFiles} t={translator('en')} />);
  assert.ok(zeroHtml.includes('dad-storage-kinds')); assert.ok(zeroHtml.includes('0 B'));
});

test('workspace folder rankings expose the three largest entries and use measured path bytes for their shares', () => {
  const result = storageResult();
  const project = result.categories[0]!;
  project.fileBytes = 2000;
  project.referencedBytes = 4000;
  project.directories = [
    { relativePath: '.', fileBytes: 400, fileCount: 2 },
    { relativePath: 'docs', fileBytes: 1, fileCount: 1 },
    { relativePath: 'build', fileBytes: 2000, fileCount: 2 },
    { relativePath: 'cache', fileBytes: 1200, fileCount: 1 },
  ];
  for (const language of ['en', 'zh'] as const) {
    const t = translator(language);
    const html = renderToStaticMarkup(<StorageResultContent result={result} t={t} />);
    const ranking = html.split('class="dad-folder-ranking"')[1]!.split('</section>')[0]!;
    const [visible, more] = ranking.split('<details');
    assert.ok(visible!.includes(t('storageDirectoryShare', { size: '3.9 KiB' })));
    assert.match(visible!, />build<.*?>50%<.*?>cache<.*?>30%</);
    assert.ok(visible!.includes(t('storageRootFiles')));
    assert.ok(!visible!.includes('>docs<'));
    assert.ok(more!.includes(t('storageDirectoryMore', { n: 1 })));
    assert.match(more!, />docs<.*?>&lt;0\.1%</);
    assert.ok(ranking.includes(t('storageDirectoryMetric')));
    assert.ok(html.includes(t('storagePartial')));
  }
});

test('workspace folder rankings keep measured zero-byte entries without rendering a percentage of zero', () => {
  const result = storageResult();
  const project = result.categories[0]!;
  project.fileBytes = 0;
  project.referencedBytes = 0;
  project.directories = [{ relativePath: 'empty-logs', fileBytes: 0, fileCount: 1 }];
  const html = renderToStaticMarkup(<StorageResultContent result={result} t={translator('en')} />);
  const ranking = html.split('class="dad-folder-ranking"')[1]!.split('</section>')[0]!;
  assert.match(ranking, /empty-logs.*?>0 B</);
  assert.doesNotMatch(ranking, /%|dad-folder-track|<details/);
});

test('folder sizes stay visible when the path total cannot support a percentage', () => {
  const result = storageResult();
  const project = result.categories[0]!;
  project.directories = [
    { relativePath: 'one', fileBytes: 1000, fileCount: 1 },
    { relativePath: 'two', fileBytes: 1000, fileCount: 1 },
  ];
  for (const total of [null, 1500, Number.MAX_SAFE_INTEGER]) {
    project.referencedBytes = total;
    const html = renderToStaticMarkup(<StorageResultContent result={result} t={translator('en')} />);
    const ranking = html.split('class="dad-folder-ranking"')[1]!.split('</section>')[0]!;
    assert.ok(ranking.includes('1000 B'));
    assert.doesNotMatch(ranking, /%|dad-folder-track/);
  }
});

test('host storage keeps nonzero locations prominent and groups empty or unavailable locations with visible status', () => {
  const base = storageResult(); const sample = base.categories[0]!;
  const host: StorageOverview = { ...base, scope: 'host', fileBytes: 6144, categories: [
    { ...sample, id: 'sessions', kind: 'sessions', fileBytes: 2048, status: 'complete', issues: [] },
    { ...sample, id: 'attachments', kind: 'attachments', fileBytes: 4096, status: 'complete', issues: [] },
    ...Array.from({ length: 10 }, (_, index) => ({ ...sample, id: `empty-${index}`, kind: 'cache', fileBytes: 0, status: 'complete' as const, uniqueFileCount: 0, fileCount: 0, largestFiles: [], directories: [], issues: [] })),
    { ...sample, id: 'unavailable', kind: 'spill', fileBytes: null, status: 'unavailable', issues: [{ code: 'root-unresolved' }] },
    { ...sample, id: 'missing', kind: 'settings', fileBytes: null, status: 'missing', issues: [{ code: 'ENOENT' }] },
  ] };
  delete host.workspaceId;
  for (const language of ['en', 'zh'] as const) {
    const t = translator(language); const html = renderToStaticMarkup(<StorageResultContent result={host} t={t} />);
    const visible = html.slice(html.indexOf('class="dad-storage-categories"'), html.indexOf('class="dad-storage-other"'));
    assert.ok(visible.indexOf('data-category="attachments"') < visible.indexOf('data-category="sessions"'));
    assert.ok(!visible.includes('data-category="empty-'));
    assert.match(html, /<details class="dad-storage-other"><summary>/);
    assert.ok(html.includes(t('storageOtherLocations', { n: 12 })));
    assert.ok(html.includes(t('storageUnavailableCount', { n: 2 })));
    assert.ok(html.includes(t('storageCategoryUnavailable'))); assert.ok(html.includes(t('storageMissing')));
    assert.ok(html.includes(t('storageIssueRoot')));
    assert.ok(!html.includes('dad-storage-bar'));
  }
});

test('storage purpose metadata is optional for older responses and strictly validated when supplied', async () => {
  const send = (value: unknown) => createArchiveApi(async () => new Response(JSON.stringify({ ok: true, value })), 'https://example.test/');
  assert.equal((await send(storageResult()).storage!('project-1')).categories[0]!.fileKinds, undefined);
  const valid = classifiedStorage();
  assert.equal((await send(valid).storage!('project-1')).categories[0]!.fileKinds?.length, 9);
  const category = valid.categories[0]!;
  const invalidKinds = [null, {}, [{ kind: 'ai-generated', fileBytes: 1, fileCount: 1 }], [{ kind: ['code'], fileBytes: 1, fileCount: 1 }],
    [{ kind: 'code', fileBytes: -1, fileCount: 1 }], [{ kind: 'code', fileBytes: 1, fileCount: 0.5 }], [{ kind: 'code', fileBytes: '1', fileCount: 1 }],
    [{ kind: 'code', fileBytes: category.fileBytes, fileCount: category.uniqueFileCount }, { kind: 'code', fileBytes: 0, fileCount: 0 }],
    [{ kind: 'code', fileBytes: category.fileBytes, fileCount: 0 }, { kind: 'documents', fileBytes: 0, fileCount: category.uniqueFileCount }],
    [{ kind: 'code', fileBytes: 1, fileCount: category.uniqueFileCount }], [{ kind: 'code', fileBytes: category.fileBytes, fileCount: 1 }]];
  for (const fileKinds of invalidKinds) await assert.rejects(send({ ...valid, categories: [{ ...category, fileKinds }] }).storage!('project-1'), ClientTransportError);
  for (const kind of ['ai-generated', ['code'], null, {}]) await assert.rejects(send({ ...valid, categories: [{ ...category, largestFiles: [{ ...category.largestFiles[0]!, kind }] }] }).storage!('project-1'), ClientTransportError);
  const unavailable = { ...valid, categories: [{ ...category, fileBytes: null, fileKinds: category.fileKinds }] };
  await assert.rejects(send(unavailable).storage!('project-1'), ClientTransportError);
  await assert.rejects(send({ ...unavailable, categories: [{ ...unavailable.categories[0]!, fileKinds: [] }] }).storage!('project-1'), ClientTransportError);
  const oldHtml = renderToStaticMarkup(<StorageResultContent result={storageResult()} t={translator('en')} />);
  assert.ok(oldHtml.includes('output/ai-generated-cache.tmp')); assert.ok(!oldHtml.includes('dad-storage-kinds'));
});
