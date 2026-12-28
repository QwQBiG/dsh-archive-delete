# 安装使用

简体中文 · [English](installation.md)

## 在 DSH 桌面端安装

在 **插件 → 添加插件** 输入包名，安装后点 **立即启用**。

```text
@qwqbig/dsh-archive-delete
```

v0.0.11 适用于 macOS 和 Windows 上的 DSH Desktop **0.2.1-rc.3 / 0.2.1-rc.5 / 0.2.2-rc.3 / 0.2.2-rc.5 / 0.3.0-rc.1 / 0.3.0-rc.4**，使用 JSONL 存储。DSH **0.3.0-rc.5** 和 **0.4.0-rc.1** 需要 v0.0.12 或更高的兼容版本。可在 [npm 版本页](https://www.npmjs.com/package/@qwqbig/dsh-archive-delete?activeTab=versions)核对发布情况。锁定桌面端版本时，可以指定插件版本，例如 `@qwqbig/dsh-archive-delete@0.0.11`。

桌面端通常使用 `desktop`，Web 使用 `web`，各自加载所在 profile 的插件。数据存放在 `DSH_HOME` 下。若提示重启，macOS 按 **⌘Q**，Windows 从系统托盘选择 **退出**，然后重新打开 DSH。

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

DSH 扫描覆盖宿主配置的存储位置，并排除已登记的项目目录。在 DSH 0.4 中，多目录工作区会标注「主目录」。选择工作区后只扫描主目录，扫描 DSH 时会排除工作区的全部目录。如果工作区包含 DSH 数据目录，扫描会从项目占用中排除整个数据目录。同一位置再次扫描时，上次结果及时间会保留到新结果返回；取消或失败后，上次结果仍会显示，并标明是较早的记录。切换扫描范围时会清空旧结果。

大小按文件长度计算，总计会将已核实的重复路径和硬链接只计一次。分类之间可能重叠，因此不能直接相加。每次扫描最多覆盖 50,000 个条目、32 层目录和约 5 秒工作；达到上限或遇到访问问题时，会标明结果不完整并列出跳过项。存储查看只读取数据。文件类型说明布局和格式，实际用途仍需结合内容判断。

## 更新

**按包名安装。** 在 **插件** 页点 **刷新**。如果详情页有 **版本** 区块，在这里选择兼容版本并确认更新。使用 v0.0.11 时也优先选这个入口，插件自带的 GitHub 升级会把来源改成本地文件。从 v0.0.12 起，DSH 接管 npm 或 Git 更新时，插件只显示对应的更新位置。Git 安装在 **发现** 页更新。

**从压缩包切到 npm。** 先确认插件管理器能工作，且 npm 上有兼容的版本。若提示同名插件已安装，在当前 profile 卸载一次本插件，再按包名添加并启用。重装后可继续使用原有回收站。

**继续用压缩包。** 打开插件详情，选择 **检查更新 → 查看并升级**，核对版本后确认。插件会每天检查 GitHub。连接失败后可在一分钟后手动重试，自动重试至少间隔一小时。遇到限流时，按 **详情** 中的时间重试。再次确认同一版本时，插件会重新核对发行信息，复用大小和校验值都匹配的缓存包。

也可以从[发行页](https://github.com/QwQBiG/dsh-archive-delete/releases)复制兼容版本的 `.tgz` 链接，粘贴到 **添加插件**。例如 v0.0.11 的地址是

```text
https://github.com/QwQBiG/dsh-archive-delete/releases/download/v0.0.11/qwqbig-dsh-archive-delete-0.0.11.tgz
```

GitHub 连接超时时可用 [npm 的 v0.0.11 压缩包](https://registry.npmjs.org/@qwqbig/dsh-archive-delete/-/dsh-archive-delete-0.0.11.tgz)。两种压缩包链接都固定到单个版本，DSH 的 **版本** 入口只对按包名安装且由宿主管理的插件显示。

### 查看安装状态

上次升级中断或失败时，版本栏会同时显示本次检查结果和上次的状态。更新的插件版本安装并运行后，旧提示会消失。发现新版本时可点击 **查看并升级**。

结果不明确时，选择 **核对安装状态** 或 **重新核对此次请求**，读取当前状态，不会重复执行已记录的安装。如果仍无法确认，请完全退出并重新打开 DSH 后再试。

已校验的更新安装包存放在 `<DSH_HOME>/archive-delete/updates/packages/`，因此升级后，profile 可能显示 `file:` 依赖。请将这些文件与 profile 一起保留，供重装使用。更新使用启动 DSH 时所在环境的网络和代理设置。

手动升级时，在同一 profile 的 **添加插件** 中输入新版 Release URL，管理器会按包名替换依赖。通过 URL 安装的版本，每次升级都需要使用新 URL；`pnpm update` 无法自动找到它。

## 升级 DSH 桌面端后

**插件被停用。** 核对[发行说明](https://github.com/QwQBiG/dsh-archive-delete/releases/latest)里的宿主版本。DSH 停用插件后，插件内的更新检查也会停止。在原 profile 通过 **版本** 更新，或在 **添加插件** 粘贴兼容的压缩包链接。安装完成后启用插件，查看组件是否正在运行。

**安装和卸载都报 `MODULE_NOT_FOUND`。** 如果路径以 `resources/runtime/primary-runtime/dependencies/pnpm/bin/pnpm.mjs` 结尾，DSH 连本地的 pnpm 都无法启动。换源或重复下载插件无法补回这个文件。用下方的 Doctor 检查原安装目录。

- `desktop-primary-runtime-link-broken` 表示目录联接目标不可用。先核对旧联接指向的目录。
- `desktop-primary-runtime-version-mismatch` 表示运行时属于其他桌面版本。`desktop-primary-runtime-linked` 仅说明正在使用联接，入口可读。
- `desktop-primary-runtime-missing`、`desktop-pnpm-missing` 或 `desktop-pnpm-unreadable` 表示运行时缺失、入口缺失或无法读取。退出 DSH，用官方完整安装包修复原安装，保留 `DSH_HOME`。然后重新打开插件页，选择 **重新检测**。

[DSH 运行时问题](https://github.com/deepseek-ai/deepseek-harness/discussions/13492)

## CLI 安装与 bundle 登记

日常使用建议通过桌面端插件管理器安装。通过 CLI 管理 Desktop profile 时，请先退出 DSH：

```sh
dsh plugin --profile desktop add @qwqbig/dsh-archive-delete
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
[archive-delete] v0.0.12 loaded · target DSH 0.2.1-rc.3 / 0.2.1-rc.5 / 0.2.2-rc.3 / 0.2.2-rc.5 / 0.3.0-rc.1 / 0.3.0-rc.4 / 0.3.0-rc.5 / 0.4.0-rc.1 (host 0.2.1-rc.5) · trash "/absolute/path/to/dsh-home/archive-delete/trash"
```

插件无法加载时，可以用 Doctor 检查 profile 登记、包文件、宿主版本和存储访问。使用 Node 24+，并将路径替换为实际的 home、profile 和 runtime：

```sh
resources="/Applications/DeepSeek Harness.app/Contents/Resources"
runtime="$resources/app.asar/dsh"
if [ -d "$resources/app/dsh" ]; then runtime="$resources/app/dsh"; fi
ELECTRON_RUN_AS_NODE=1 \
  "/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness" --expose-internals \
  "$HOME/.dsh/profiles/desktop/node_modules/@qwqbig/dsh-archive-delete/lib/doctor.js" \
  --home "$HOME/.dsh" --profile desktop \
  --runtime "$runtime"
```

```powershell
$app = Join-Path $env:LOCALAPPDATA 'Programs\DeepSeek Harness'
$runtime = Join-Path $app 'resources\app.asar\dsh'
if (Test-Path "$app\resources\app\dsh") { $runtime = "$app\resources\app\dsh" }
$previous = $env:ELECTRON_RUN_AS_NODE
try {
  $env:ELECTRON_RUN_AS_NODE = '1'
  & "$app\DeepSeek Harness.exe" --expose-internals `
    "$HOME\.dsh\profiles\desktop\node_modules\@qwqbig\dsh-archive-delete\lib\doctor.js" `
    --home "$HOME\.dsh" --profile desktop --runtime $runtime
} finally {
  $env:ELECTRON_RUN_AS_NODE = $previous
}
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
| 宿主不受支持 | 使用 Desktop `0.2.1-rc.3` / `0.2.1-rc.5` / `0.2.2-rc.3` / `0.2.2-rc.5` / `0.3.0-rc.1` / `0.3.0-rc.4` / `0.3.0-rc.5` / `0.4.0-rc.1` 和 JSONL 存储；弹窗显示检测到的版本 |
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
