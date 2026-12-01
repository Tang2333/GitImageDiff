# Git Image Diff

在 VS Code 的源代码管理面板点击已修改的图片，编辑区域会左右显示修改前和修改后的版本。图片默认适应窗口，点击 **100%** 可查看原始尺寸。

| 点击位置 | 左侧 | 右侧 |
| --- | --- | --- |
| 更改 | 暂存区中的版本，未暂存时为 HEAD | 工作区 |
| 暂存的更改 | HEAD | 暂存区 |
| 图表 → 展开提交 → 图片文件 | 对比基准提交 | 所选提交 |

当 VS Code 只打开一个版本时，例如图表中的新增或删除文件，编辑区域显示该版本的图片。

支持 PNG、APNG、JPEG、GIF、WebP、BMP、ICO、AVIF 和 SVG。Git LFS 图片优先使用本地对象缓存，也可以使用内容完全匹配的工作区文件。对象缺失时，点击 **下载 Git LFS 图片** 可从 Git LFS 远程下载该版本，下载使用本机 Git LFS 和仓库的远程配置。

## 安装

需要桌面版 VS Code 1.148 或更新版本。打开 VS Code 的扩展面板，从右上角 `…` 菜单选择 **从 VSIX 安装…**，然后选择 `git-image-diff-0.1.0.vsix`。

## 开发

用 VS Code 打开项目目录并按 `F5`，在启动的扩展开发宿主中打开 Git 仓库。使用 `npm test` 运行 Git LFS 测试，使用 `npx @vscode/vsce package --allow-missing-repository --skip-license` 打包。
