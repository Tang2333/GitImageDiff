# Git Image Diff

[简体中文](#简体中文) · [English](#english)

本地从 VSIX 安装后，可在扩展详情页的齿轮菜单中选择 **查看演示动图**，或在命令面板运行 **Git Image Diff: 查看演示动图**，直接播放安装包中的演示。

After installing from a local VSIX, choose **View Demos** from the extension’s gear menu or run **Git Image Diff: View Demos** from the Command Palette to play the bundled animations.

![演示像素差异、同步缩放和滑动分割 / Demo of pixel differences, synchronized zoom, and swipe split](docs/images/image-comparison.gif)

![从 Git 更改、暂存区、历史提交和资源管理器打开图片对比 / Open a comparison from Changes, Staged Changes, Commit History, or Explorer](docs/images/open-comparison.gif)

![从 Git Image Diff 侧栏打开对比，并在侧栏、编辑器标签页和图片标题栏复制文件信息 / Open a comparison from the Git Image Diff sidebar and copy file information from the sidebar, editor tab, or image header](docs/images/sidebar-copy.gif)

## 简体中文

在 VS Code 的源代码管理面板点击已修改的图片，编辑区域会从左到右显示 **修改前**、**修改后** 和 **差异图**。

在资源管理器中选中两张图片，右键选择 **使用 Git Image Diff 对比**。左右标题栏显示各自相对于工作区的路径。支持差异编辑器关联的 VS Code 也可以用 **选择以进行比较** 和 **与已选项目进行比较** 逐张选择。TRAE 1.107.1 的原生本地文件比较会打开 IDE 自带预览，进入扩展视图时请使用 **使用 Git Image Diff 对比**。

### Git Image Diff 侧栏

在左侧活动栏点击 **Git Image Diff**。上方的 **资源管理器** 显示工作区文件，支持在树中选中两张图片，或逐张选择后对比。下方的 **打开的对比项** 跟随编辑器标签页更新，可切换、在侧边打开、保留预览、固定或批量关闭对比项。打开多个编辑器组时，列表会按组显示。

右键对比项可复制文件名、全路径或工作区相对路径。不同的源文件按左图、右图顺序逐行复制。同一路径的两个 Git 版本只复制一次。

如需使用原生文件树，在命令面板运行 **视图：移动视图**（**View: Move View**），将原生资源管理器的 **文件夹** 视图移到 **Git Image Diff**。将它拖到 **打开的对比项** 上方，再通过视图标题右键菜单隐藏插件自带的 **资源管理器**。VS Code 会将原生文件树移动到新位置。

### 对比操作

在对比视图中右键切换展示方式。新打开的对比会沿用上次选择的方式，重启 VS Code 后也会记住。

| 展示方式 | 操作 |
| --- | --- |
| 三栏平铺 | 并排查看两张图片和差异图 |
| 滑动分割 | 拖动中间的分割线，从左右两侧查看不同图片 |
| 透明度叠加 | 用底部滑杆调整上层图片的不透明度 |
| 闪烁切换 | 两张图片在同一位置交替显示，底部按钮可暂停或继续 |
| 放大镜联动 | 移动鼠标，在三栏查看同一像素位置的局部放大图 |

- 在任意图片上滚动鼠标滚轮，图片会以鼠标指向的像素为中心同步缩放。
- 按住鼠标左键拖动任意图片，图片会同步平移。
- 点击 **100%** 按原始尺寸查看，点击 **适应窗口** 恢复默认视图。
- 将鼠标移到任意图片上，三个十字会在同一帧随鼠标连续移动。修改前和修改后两栏的下方显示从 0 开始的像素 X、Y 坐标和 RGBA 值。
- 在对比视图中右键选择 **保存**，或按 **Command+S**，在弹窗中选择 PNG 的位置和文件名。弹窗默认打开上一次成功保存的目录，重启 VS Code 后仍会记住。
- 右键选择 **复制**，或按 **Command+C**，将同一张 PNG 写入系统剪贴板，可在支持粘贴图片的应用中使用。
- 右键左图或右图的标题栏或图片区域，可复制该图的文件名、全路径或工作区相对路径。右键顶部编辑器标签页或差异图，可按左、右顺序复制两边的文件信息。叠加和闪烁模式的共享画面也会复制两边的信息。
- 保存和复制都包含当前展示方式下的画面、标题栏和状态栏。鼠标停在图片上时，截图也会包含十字标记、像素坐标和 RGBA 读数。

调整编辑区宽度时，图片保持原始长宽比。超出各自分栏的部分会被裁剪。

差异图以灰度显示相同像素，容差内的差异显示蓝色，超过容差的差异显示红色。拖动第三栏底部的滑杆或直接输入数字可调整容差。容差取 RGB 或 Alpha 通道的最大差值，范围为 0–255，首次默认 18。新打开的对比会沿用上次调节的容差值，重启 VS Code 后也会记住。完全透明的像素忽略 RGB 值，仅一侧存在的像素显示红色。两张图按左上角对齐，动画图片比较默认帧。

| 点击位置 | 左侧 | 右侧 |
| --- | --- | --- |
| 更改 | 暂存区中的版本，未暂存时为 HEAD | 工作区 |
| 暂存的更改 | HEAD | 暂存区 |
| 图表 → 展开提交 → 图片文件 | 对比基准提交 | 所选提交 |

当 VS Code 只打开一个版本时，例如图表中的新增或删除文件，编辑区域显示该版本的图片。

支持 PNG、APNG、JPEG、GIF、WebP、BMP、ICO、AVIF 和 SVG。Git LFS 图片优先使用本地对象缓存，也可以使用内容完全匹配的工作区文件。对象缺失时，点击 **下载 Git LFS 图片** 可从 Git LFS 远程下载该版本，下载使用本机 Git LFS 和仓库的远程配置。

### 安装

支持桌面版 VS Code 1.106.1 或更新版本。已验证基于 VS Code 1.106.1 的 CodeBuddy CN 和基于 1.107.1 的 TRAE。打开扩展面板，从右上角 `…` 菜单选择 **从 VSIX 安装…**，然后选择 `git-image-diff-0.9.5.vsix`。

### 开发

用 VS Code 打开项目目录并按 `F5`，在启动的扩展开发宿主中打开 Git 仓库。使用 `npm test` 运行 Git LFS 和像素差异测试。

在项目根目录运行 `npx @vscode/vsce package --allow-missing-repository --no-rewrite-relative-links`。各版本的 `git-image-diff-<版本号>.vsix` 统一保存在项目根目录。发布商店时，将 `docs/images/` 下的演示动图托管到公开的 HTTPS 地址，并用 `--baseImagesUrl` 指定资源基址。打包工具会把动图的相对路径拼接到该基址后。

## English

Click a changed image in the VS Code Source Control view to see the **Before**, **After**, and **Difference** images side by side.

To compare two files in the Explorer, select both images, right-click, and choose **Compare with Git Image Diff**. The headers show each file’s path relative to the workspace. VS Code versions that support diff editor associations also let you pick the files individually with **Select for Compare** and **Compare with Selected**. In TRAE 1.107.1, the native compare command opens the built-in preview. Use **Compare with Git Image Diff** to open the extension’s view.

### Git Image Diff sidebar

Select **Git Image Diff** in the Activity Bar. The **Explorer** view shows workspace files and lets you compare two images from a multi-selection or select them one at a time. **Open Comparisons** follows the editor tabs and supports switching, opening to the side, keeping previews open, pinning, and closing multiple comparisons at once. The list shows editor groups when applicable.

Right-click a comparison to copy its file names, full paths, or workspace-relative paths. Each distinct source file appears on a separate line, from left to right. Two Git revisions of the same path produce one line.

To use the built-in file tree, run **View: Move View** from the Command Palette and move the Explorer’s **Folders** view to **Git Image Diff**. Drag it above **Open Comparisons**, then hide the extension’s **Explorer** view from the view header context menu. VS Code moves the built-in file tree to its new location.

### Comparing images

Right-click the comparison to switch display modes. New comparisons use the last selected mode, including after restarting VS Code.

| Display mode | How to use it |
| --- | --- |
| Three columns | View both images and the difference side by side. |
| Swipe split | Drag the divider to reveal each image. |
| Opacity overlay | Adjust the opacity of the top image with the bottom slider. |
| Blink comparison | Alternate between the two images in place. Use the bottom button to pause or resume. |
| Linked magnifiers | Move the pointer to magnify the same area in all three panes. |

- Scroll over an image to zoom all panes around the pixel under the pointer.
- Drag an image with the left mouse button to pan all panes together.
- Click **100%** to view actual size, or click **Fit to view** to restore the default view.
- The crosshairs track the same position across the three panes. The Before and After status bars show zero-based X and Y coordinates and RGBA values.
- Right-click and choose **Save**, or press **Command+S**, to save the comparison as a PNG. The dialog remembers the last successful save directory across restarts.
- Choose **Copy**, or press **Command+C**, to copy the same PNG to the system clipboard.
- Right-click a source image or its header to copy that image’s file name, full path, or workspace-relative path. Right-click the editor tab, the difference image, or the shared image in opacity overlay or blink mode to copy both sources in left-to-right order.
- Saved and copied images include the current view, headers, and status bars. When the pointer is over an image, they also include the crosshairs, coordinates, and RGBA values.

Resizing the editor preserves each image’s aspect ratio and clips it to its pane.

The difference image shows matching pixels in gray, changes within tolerance in blue, and changes above tolerance in red. Use the slider or number field to set the tolerance from 0 to 255. It is measured as the largest difference across the RGBA channels. The initial value is 18, and new comparisons remember the last value across restarts. Fully transparent pixels are compared without their RGB values. Pixels that exist in only one image are red. Images align at the top left, and animated images are compared using their default frames.

| Source Control entry | Before | After |
| --- | --- | --- |
| Changes | Staged version, or HEAD if no version is staged | Working tree |
| Staged Changes | HEAD | Staged version |
| Source Control Graph → expanded commit → image file | Comparison base commit | Selected commit |

If VS Code opens a single version, as it can for a file added or deleted in a commit, the editor shows that version.

Supported formats include PNG, APNG, JPEG, GIF, WebP, BMP, ICO, AVIF, and SVG. Git LFS images use the local object cache or an exact match in the working tree. If an object is missing, **Download Git LFS image** uses your local Git LFS installation and the repository’s remote configuration to fetch that version.

### Installation

Supports desktop VS Code 1.106.1 and later. Tested with CodeBuddy CN based on 1.106.1 and TRAE based on 1.107.1. In the Extensions view, open the `…` menu, choose **Install from VSIX…**, and select `git-image-diff-0.9.5.vsix`.

### Development

Open the project in VS Code and press `F5`. In the Extension Development Host, open a Git repository. Run `npm test` to check Git LFS and pixel differences.

Run `npx @vscode/vsce package --allow-missing-repository --no-rewrite-relative-links` from the project root. Keep each version’s `git-image-diff-<version>.vsix` in the project root. For a Marketplace build, host the GIFs under `docs/images/` at public HTTPS URLs and use `--baseImagesUrl` to resolve their relative paths to the hosted files.
