<p align="center">
  <img src="https://raw.githubusercontent.com/QwQBiG/dsh-archive-delete/main/assets/icon-180.png?view=desktop" alt="归档回收站图标" width="84" height="84">
</p>

<h1 align="center">dsh-archive-delete</h1>

<p align="center">DeepSeek Harness 的归档回收站与存储概览。</p>

<div align="center">

[安装](#安装) · [界面截图](#界面预览) · [最新发行版](https://github.com/QwQBiG/dsh-archive-delete/releases/latest) · [English](README.md)

</div>

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="https://raw.githubusercontent.com/QwQBiG/dsh-archive-delete/main/assets/screenshots/zh-archives.png?view=0.0.11">
    <img src="https://raw.githubusercontent.com/QwQBiG/dsh-archive-delete/main/assets/demo-zh.gif?view=0.0.11" alt="在 DSH 桌面端将两条会话移入回收站、恢复两条会话，并扫描工作区存储" width="900">
  </picture>
</p>

<p align="center">在 DSH 桌面端用示例数据录制。</p>

## 安装

打开 **插件 → 添加插件**，输入 npm 包名。安装完成后点 **立即启用**。

```text
@qwqbig/dsh-archive-delete
```

**下次更新**　在插件页点 **刷新**，打开插件详情，在 **版本** 中选择 **更新到**。如果你用的是 `.tgz` 安装包，可以继续使用插件内的 **检查更新**，或[切换到 npm](docs/installation.zh-CN.md#更新)。

**兼容性**　macOS 和 Windows，JSONL 存储。v0.0.11 支持 DSH Desktop 0.2.1-rc.3、0.2.1-rc.5、0.2.2-rc.3、0.2.2-rc.5、0.3.0-rc.1 和 0.3.0-rc.4。DSH 0.3.0-rc.5 和 0.4.0-rc.1 需要 v0.0.12 或更高的兼容版本。安装前请核对[已发布版本](https://github.com/QwQBiG/dsh-archive-delete/releases/latest)。

[升级后插件被停用，或找不到 pnpm.mjs](docs/installation.zh-CN.md#升级-dsh-桌面端后)

## 管理归档与存储

- **移入回收站。** 在已归档会话的菜单里选 **移入回收站**。批量处理时，打开插件详情里的 **管理归档、回收站与存储**，按大小排序并勾选会话。底栏会显示所选记录的估算大小，确认页可核对随主会话一起移动的专属子代理。
- **恢复或释放空间。** 在 **回收站** 里可以把会话恢复到原工作区，也可以永久清除所选日志。回收站会一直保留到你决定如何处理。[回收站与恢复](docs/operations.zh-CN.md)
- **找出占空间的目录。** 在 **存储概览** 选工作区并开始扫描，总量下方会列出占用最大的三项。一级目录各算一项，根目录里的文件合算一项。展开可查看其余位置、大文件和文件类型。

## 界面预览

<details>
<summary>展开查看截图</summary>

**归档会话菜单**

![归档会话菜单中「移入回收站」旁的垃圾桶图标](https://raw.githubusercontent.com/QwQBiG/dsh-archive-delete/main/assets/screenshots/zh-archive-menu.png?view=0.0.11)

**已归档**

![已勾选两条归档会话，底栏显示数量和估算大小](https://raw.githubusercontent.com/QwQBiG/dsh-archive-delete/main/assets/screenshots/zh-archives.png?view=0.0.11)

**回收站**

![回收站中已选中的两条会话、实测总大小和恢复按钮](https://raw.githubusercontent.com/QwQBiG/dsh-archive-delete/main/assets/screenshots/zh-trash.png?view=0.0.11)

**工作区存储**

![工作区扫描总量，以及占用最大的三个目录、大小和占比](https://raw.githubusercontent.com/QwQBiG/dsh-archive-delete/main/assets/screenshots/zh-storage.png?view=0.0.11)

</details>

## 项目资料

[更新日志](CHANGELOG.zh-CN.md) · [参与贡献](CONTRIBUTING.zh-CN.md) · [架构](docs/architecture.zh-CN.md) · [验证记录](docs/acceptance.zh-CN.md) · [Apache-2.0](LICENSE)
