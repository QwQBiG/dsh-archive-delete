<p align="center">
  <img src="https://raw.githubusercontent.com/QwQBiG/dsh-archive-delete/main/assets/icon-180.png?view=desktop" alt="Archive Delete icon" width="84" height="84">
</p>

<h1 align="center">dsh-archive-delete</h1>

<p align="center">A trash bin and storage overview for DeepSeek Harness.</p>

<div align="center">

[Install](#install) · [Screenshots](#preview) · [Latest release](https://github.com/QwQBiG/dsh-archive-delete/releases/latest) · [简体中文](README.zh-CN.md)

</div>

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="https://raw.githubusercontent.com/QwQBiG/dsh-archive-delete/main/assets/screenshots/en-archives.png?view=0.0.11">
    <img src="https://raw.githubusercontent.com/QwQBiG/dsh-archive-delete/main/assets/demo-en.gif?view=0.0.11" alt="DSH Desktop demo of moving two conversations to trash, restoring them, and scanning workspace storage" width="900">
  </picture>
</p>

<p align="center">Recorded in DSH Desktop with sample data.</p>

## Install

Open **Plugins → Add plugin**, enter the npm package name and choose **Enable now** after installation.

```text
@qwqbig/dsh-archive-delete
```

**Next update**　Select **Refresh** in Plugins. Open the plugin details, then choose **Update to** in **Versions**. If you installed a `.tgz`, use the plugin’s **Check** button or [switch to npm](docs/installation.md#updates).

**Compatibility**　macOS and Windows with JSONL storage. v0.0.11 supports DSH Desktop 0.2.1-rc.3, 0.2.1-rc.5, 0.2.2-rc.3, 0.2.2-rc.5, 0.3.0-rc.1 and 0.3.0-rc.4. DSH 0.3.0-rc.5 and 0.4.0-rc.1 require v0.0.12 or a later compatible build. Check the [published releases](https://github.com/QwQBiG/dsh-archive-delete/releases/latest) before installing.

[Plugin disabled after a Desktop update or missing pnpm.mjs](docs/installation.md#after-upgrading-dsh-desktop)

## Manage archives and storage

- **Move conversations to trash.** Choose **Move to trash** in an archived conversation’s menu. For a batch, open **Manage archives, trash and storage** in plugin details, sort by size and select the conversations. The footer estimates the size of your selection. The confirmation also lists the dedicated subagents that will move with them.
- **Restore or free space.** Open **Trash** to restore a conversation to its original workspace or permanently delete the selected logs. Entries stay in trash until you decide what to do with them. [Trash and recovery](docs/operations.md)
- **Find what takes up space.** In **Storage overview**, select a workspace and start a scan. Below the total, you’ll see the three largest locations. Each top-level folder has its own row, and files at the root are grouped together. Expand the remaining locations, largest files or file types for a closer look.

## Preview

<details>
<summary>View screenshots</summary>

**Archived session menu**

![Archived session menu with a trash icon beside Move to trash](https://raw.githubusercontent.com/QwQBiG/dsh-archive-delete/main/assets/screenshots/en-archive-menu.png?view=0.0.11)

**Archived conversations**

![Two archived conversations selected, with the count and estimated size in the footer](https://raw.githubusercontent.com/QwQBiG/dsh-archive-delete/main/assets/screenshots/en-archives.png?view=0.0.11)

**Trash**

![Two selected conversations in trash with their measured total and the restore action](https://raw.githubusercontent.com/QwQBiG/dsh-archive-delete/main/assets/screenshots/en-trash.png?view=0.0.11)

**Workspace storage**

![The workspace storage total followed by the three largest folders, their sizes and shares](https://raw.githubusercontent.com/QwQBiG/dsh-archive-delete/main/assets/screenshots/en-storage.png?view=0.0.11)

</details>

## Project links

[Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Architecture](docs/architecture.md) · [Verification](docs/acceptance.md) · [Apache-2.0](LICENSE)
