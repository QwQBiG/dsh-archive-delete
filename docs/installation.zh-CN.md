# 安装使用

简体中文 · [English](installation.md)

## 在 DSH 桌面端安装

下方 v0.0.11 安装包适用于 macOS 和 Windows 上的官方 DSH Desktop **0.2.1-rc.3 / 0.2.1-rc.5 / 0.2.2-rc.3 / 0.2.2-rc.5 / 0.3.0-rc.1 / 0.3.0-rc.4**，会话存储需使用 JSONL。

打开 **插件 → 添加插件**，输入以下 URL 并启用：

```text
https://github.com/QwQBiG/dsh-archive-delete/releases/download/v0.0.11/qwqbig-dsh-archive-delete-0.0.11.tgz
```

Release 安装包可直接使用。提示重启时，请完全退出 DSH 再重新打开：macOS 使用 **⌘Q／退出**，Windows 使用 **退出**。如果 DSH 仍驻留在 Windows 托盘，也要从托盘菜单退出。

请安装到你实际使用的 profile。Desktop 通常使用 `desktop`，Web 通常使用 `web`，各自加载所安装的插件。插件数据存放在宿主的 `DSH_HOME` 下。

## 管理会话

打开插件详情中的 **管理归档、回收站与存储**，或已归档会话菜单中的 **移入回收站**。

| 界面 | 操作 |
| --- | --- |
| 已归档 | 选择会话，核对专属子代理后确认移入回收站 |
| 待重启处理 | 重新核对并尝试立即移动，或取消请求 |
| 回收站 | 恢复所选会话，或选择 **永久清除** 后单独确认 |
| 存储概览 | 扫描 DSH 或所选工作区 |

底栏会汇总所选行的大小，归档列表显示估算值，回收站显示实测值。确认时可查看本次实际处理的会话及其专属子代理。每次最多选择 100 项。全选只覆盖当前页，换页、切换页签或排序后会清空选择。可以保留默认顺序，也可以按大小从大到小排列。

DSH 可以释放自己持有的闲置会话，直接移入回收站。如果会话仍在排队，从侧栏菜单再次选择 **移入回收站**，弹窗会定位到这条会话。选 **取消等待并重新核对** 可以重新预览并确认，选 **取消待处理** 可以让会话留在归档里。运行中的任务、待处理输入或其他进程占用会话时，可在操作结果中查看原因。

恢复的会话会回到原工作区，并保持已归档状态。原工作区已不存在时，归入未分组。遇到损坏记录时，展开提示即可查看原因。

回收站内容会保留到你主动清除。永久清除会删除所选会话日志、专属子代理日志和恢复记录，无法撤销。共享附件、spill 文件和项目文件仍保留在各自位置。

## 存储概览

选择 **扫描 DSH 存储**，或选定一个已登记的工作区，再点击 **扫描所选工作区**。点击按钮后才开始扫描。需要更新可选工作区时，点击 **刷新工作区列表**；要停止扫描，点击 **取消扫描**。

扫描结束后可以看到已测得的总量。工作区下方列出占用最大的三项，以及它们在已测路径中的占比。每个一级目录单独统计，根目录里的文件合并统计。展开可查看其余位置、文件类型或大文件。扫描只完成了一部分时，**统计详情** 会列出跳过的项目。

DSH 扫描覆盖宿主配置的存储位置，并排除已登记的项目目录。要查看项目文件，请选择对应的工作区。如果工作区包含 DSH 数据目录，扫描会从项目占用中排除整个数据目录。同一位置再次扫描时，上次结果及时间会保留到新结果返回；取消或失败后，上次结果仍会显示，并标明是较早的记录。切换扫描范围时会清空旧结果。

大小按文件长度计算，总计会将已核实的重复路径和硬链接只计一次。分类之间可能重叠，因此不能直接相加。每次扫描最多覆盖 50,000 个条目、32 层目录和约 5 秒工作；达到上限或遇到访问问题时，会标明结果不完整并列出跳过项。存储查看只读取数据。文件类型说明布局和格式，实际用途仍需结合内容判断。

## 更新

DSH 运行期间，插件每天检查一次 GitHub。要手动检查，可在插件详情或管理弹窗底部点击 **检查更新**。

选择 **查看并升级**，阅读更新说明后点击 **确认升级**。插件会校验安装包，再交给当前 profile 的 DSH 管理器替换。已安装版本与正在运行的版本不同时，完全退出并重新打开 DSH，即可加载。

如果连接 GitHub 超时、连接失败或请求受限，展开 **详情** 可查看下次能手动检查的时间。普通网络错误从上次检查起等一分钟就能手动重试，自动重试则至少等一小时。遇到限流，手动检查也要等到界面显示的时间。

### 通过 npm 更新

1. 在 npm 版本列表中选一个已发布的新版，核对它支持的 DSH 桌面端版本。[查看 npm 版本列表](https://www.npmjs.com/package/@qwqbig/dsh-archive-delete?activeTab=versions)
2. 回到插件的 **详情**，输入该版本号，点击下载链接保存 `.tgz` 文件。
3. 在同一 profile 打开 **插件 → 添加插件**，粘贴所下载文件的完整路径。也可以复制下载链接地址，直接粘贴到 **添加插件**。安装后，在插件详情核对正在运行的版本。

即使旧版插件已被停用，也可以把下面的 npm 地址粘贴到 **添加插件**，从 v0.0.10 升级到 v0.0.11。

```text
https://registry.npmjs.org/@qwqbig/dsh-archive-delete/-/dsh-archive-delete-0.0.11.tgz
```

### 查看安装状态

上次升级中断或失败时，版本栏会同时显示本次检查结果和上次的状态。更新的插件版本安装并运行后，旧提示会消失。发现新版本时可点击 **查看并升级**。

结果不明确时，选择 **核对安装状态** 或 **重新核对此次请求**，读取当前状态，不会重复执行已记录的安装。如果仍无法确认，请完全退出并重新打开 DSH 后再试。

已校验的更新安装包存放在 `<DSH_HOME>/archive-delete/updates/packages/`，因此升级后，profile 可能显示 `file:` 依赖。请将这些文件与 profile 一起保留，供重装使用。更新使用启动 DSH 时所在环境的网络和代理设置。

手动升级时，在同一 profile 的 **添加插件** 中输入新版 Release URL，管理器会按包名替换依赖。通过 URL 安装的版本，每次升级都需要使用新 URL；`pnpm update` 无法自动找到它。

## 升级 DSH 桌面端后

DSH `0.3.0-rc.4` 会停用 v0.0.10，插件里的更新按钮也会随之消失。可以直接覆盖安装，保留原来的回收站。

1. 在原来的 profile 中打开 **插件 → 添加插件**，粘贴本页顶部的 v0.0.11 安装包地址。
2. 安装完成后，点击 **立即启用**。如果已关闭安装窗口，打开插件详情页的启用开关。
3. 按提示完全退出并重新打开 DSH，确认详情页显示 v0.0.11 且组件正在运行。

锁定在 `0.2.2-rc.5` 或 `0.3.0-rc.1` 的用户也可以安装 v0.0.11。其他桌面端版本请先核对[发行说明](https://github.com/QwQBiG/dsh-archive-delete/releases/latest)中的兼容列表。

如果安装、升级或卸载时提示找不到桌面端的 `resources/runtime/primary-runtime/dependencies/pnpm/bin/pnpm.mjs`，并报 `MODULE_NOT_FOUND`，请检查 DSH 桌面端的安装目录。缺少内置运行时会阻止插件管理器工作。请用完整的官方安装包修复或重装桌面端，并保留原来的 `DSH_HOME`。将 Doctor 指向桌面端的打包运行时后，可以检查是整套运行时缺失，还是 pnpm 入口缺失。 [DSH 运行时问题](https://github.com/deepseek-ai/deepseek-harness/discussions/13492)

插件在兼容的宿主上加载后才会每日检查更新。如果 DSH 在启动时拦下插件，旧记录到了预定时间也可能不再刷新。插件重新加载后，只有宿主和插件版本都匹配才会复用旧结果。

## CLI 安装与 bundle 登记

日常使用建议通过桌面端插件管理器安装。通过 CLI 管理 Desktop profile 时，请先退出 DSH：

```sh
dsh plugin --profile desktop add https://github.com/QwQBiG/dsh-archive-delete/releases/download/v0.0.11/qwqbig-dsh-archive-delete-0.0.11.tgz
```

检查 `<DSH_HOME>/profiles/desktop/package.json`，`dsh.profile.bundles` 中应包含一次包名。CLI 仅安装依赖时，补上该条目并保留其他字段：

```json
{
  "dsh": {
    "profile": {
      "bundles": ["@qwqbig/dsh-archive-delete"]
    }
  }
}
```

启动 DSH 并打开管理弹窗。独立 CLI 若拒绝保留的 `desktop` profile，可改用 Desktop 管理器。

## 加载与 Doctor

安装后，打开管理弹窗，并在插件详情中确认组件处于运行状态。成功启动时，日志还会出现：

```text
[archive-delete] v0.0.11 loaded · target DSH 0.2.1-rc.3 / 0.2.1-rc.5 / 0.2.2-rc.3 / 0.2.2-rc.5 / 0.3.0-rc.1 / 0.3.0-rc.4 (host 0.2.1-rc.5) · trash "/absolute/path/to/dsh-home/archive-delete/trash"
```

插件无法加载时，可以用 Doctor 检查 profile 登记、包文件、宿主版本和存储访问。使用 Node 24+，并将路径替换为实际的 home、profile 和 runtime：

```sh
ELECTRON_RUN_AS_NODE=1 \
  "/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness" --expose-internals \
  "$HOME/.dsh/profiles/desktop/node_modules/@qwqbig/dsh-archive-delete/lib/doctor.js" \
  --home "$HOME/.dsh" --profile desktop \
  --runtime "/Applications/DeepSeek Harness.app/Contents/Resources/app.asar/dsh"
```

```powershell
& 'C:\path\to\node.exe' `
  "$HOME\.dsh\profiles\desktop\node_modules\@qwqbig\dsh-archive-delete\lib\doctor.js" `
  --home "$HOME\.dsh" --profile desktop `
  --runtime 'C:\path\to\dsh-runtime'
```

Doctor 能通过 profile 找到运行时时，可省略 `--runtime`。检查桌面端安装时，请指向应用目录里的 `resources/app/dsh` 或 `resources/app.asar/dsh`。如果运行时在 ASAR 内，请在环境中设置 `ELECTRON_RUN_AS_NODE=1`，再用桌面端程序执行 Doctor，方式参照上面的 macOS 示例。如果管理器无法安装新版，可以解压最新发行包，用相同参数运行其中的 `package/lib/doctor.js`。使用 `--json` 输出结构化结果，`--lang en` 或 `--lang zh` 选择语言。Doctor 读取配置和访问权限。要确认当前实例是否已加载插件，请查看启动日志和管理弹窗。

## 卸载

使用插件管理器的卸载操作。CLI 卸载时，先退出 DSH，再执行：

```sh
dsh plugin --profile desktop remove @qwqbig/dsh-archive-delete
```

相同 profile 的 `dsh.profile.bundles` 若仍有本包，移除该条目后重新打开 DSH。`<DSH_HOME>/archive-delete/` 会保留回收站、恢复记录和更新安装包，供以后重装使用。

## 下载校验

需要校验下载包时，将配套的 [SHA-256 文件](https://github.com/QwQBiG/dsh-archive-delete/releases/download/v0.0.11/qwqbig-dsh-archive-delete-0.0.11.tgz.sha256) 保存在安装包旁边，再执行：

```sh
shasum -a 256 -c qwqbig-dsh-archive-delete-0.0.11.tgz.sha256
```

```powershell
Get-FileHash .\qwqbig-dsh-archive-delete-0.0.11.tgz -Algorithm SHA256
Get-Content .\qwqbig-dsh-archive-delete-0.0.11.tgz.sha256
```

## 排错

| 现象 | 处理 |
| --- | --- |
| 已安装包但没有管理按钮 | 检查当前 profile、bundle 条目和启动日志 |
| `skipping profile bundle … cannot resolve` | 重装依赖，或在卸载后移除残留 bundle 条目 |
| 宿主不受支持 | 使用 Desktop `0.2.1-rc.3` / `0.2.1-rc.5` / `0.2.2-rc.3` / `0.2.2-rc.5` / `0.3.0-rc.1` / `0.3.0-rc.4` 和 JSONL 存储；弹窗显示检测到的版本 |
| 桌面端内置 `pnpm.mjs` 报 `MODULE_NOT_FOUND` | 用 Doctor 检查桌面端安装并修复缺失的运行时，见 [升级 DSH 桌面端后](#升级-dsh-桌面端后) |
| `ERR_PNPM_IGNORED_BUILDS` | 核对请求脚本的具体包；本 Release 包已预编译 |
| `duplicated mapping key` | 修复 profile 的 `pnpm-workspace.yaml` 中重复／无效的 `allowBuilds` 键，含 `:` 的键加引号 |
| 内部 Node 包装器报 `exec: : not found` | 使用 Desktop 管理器，开发／Doctor 使用真实 Node 24+ 可执行文件 |
| GitHub 检查失败或限流 | 在 **详情** 查看可重试的时间，或按[更新](#更新)中的步骤添加兼容版本的 npm 安装包 |
| 安装包校验失败 | 重新检查并核对当前发行版 |
| 已安装和正在运行版本不同 | 完整退出并重新打开 DSH |
| 损坏记录提示或转换失败 | 保留诊断，参照 [操作恢复](operations.zh-CN.md) |

## 诊断与删除历史

展开列表下方的 **说明与诊断**，可查看宿主的即时释放检查、保留说明和既往操作结果。点击 **刷新** 可以重新检查宿主。当前没有加载会话时，会话相关检查会显示为「尚未验证」。

在 **回收站** 中展开 **最近永久删除**，可以查看会话 ID、确认时间和大小。这里显示近 30 天内最多 200 条记录，归档操作不可用时仍可查看。保留与恢复细节见[操作流程](operations.zh-CN.md)。

Doctor 也可以直接列出完整原因码表，无需检查 profile：

```sh
node lib/doctor.js --codes --lang en
node lib/doctor.js --codes --lang zh --json
```

在构建后的源码仓库中使用 Node 24+ 运行以上命令。需要生成隔离宿主报告时，可按[贡献指南](../CONTRIBUTING.zh-CN.md)操作。

[开发](../CONTRIBUTING.zh-CN.md) · [验证记录](acceptance.zh-CN.md)
