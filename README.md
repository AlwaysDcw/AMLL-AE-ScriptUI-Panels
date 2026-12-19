# AMLL-AE-ScriptUI-Panels

[中文](#中文) · [English](#english)

## 中文

> **AI 开发声明：本项目全部代码由 AI 开发，使用前请自行审阅。**
>
> **英文版说明：** 英文面板 `AMLLyricPanel.en.jsx` 由 AI 翻译，本页英文部分同样是中文部分的 AI 翻译；中文为原文。如译文有歧义，以中文版为准。

一个 After Effects 的 ScriptUI 歌词动画面板：导入歌词后，按 AMLL / Apple Music 风格生成可编辑的 AE 歌词图层与关键帧。

### 安装

1. 选择面板：中文版下载 [AMLLyricPanel.jsx](AMLLyricPanel.jsx)；英文版（AI 翻译）下载 [AMLLyricPanel.en.jsx](AMLLyricPanel.en.jsx)。
2. 将所选文件复制到 After Effects 的 `ScriptUI Panels` 目录，重启 AE 后在「窗口」菜单中打开即可。

### 快速上手

1. 在「歌词」页点击「导入歌词…」，选择歌词文件。
2. 点击「全选」，再点击「生成歌词」。
3. 面板会按默认预设为当前合成生成歌词动画。调整参数后点击「应用修改」即可更新已有图层。

### 功能

- 逐字动效：K 歌扫光、逐字上浮、逐字强调、长音高光。
- 布局：位置 / 缩放弹性动画、景深模糊、自动换行、对齐、间奏圆点。
- 字幕：翻译、和声、注音（ruby）、对唱。

### 支持的歌词格式

TTML、LRC、增强 LRC（A2）、SPL、SRT、WebVTT、ASS / SSA、YRC、明文 QRC、LYS、LYL、LQE。

按文件内容与扩展名自动识别；只读取明文歌词，不读取加密文件。

### 文件

- `AMLLyricPanel.jsx`：中文版插件本体（单文件，全部运行代码已内联）
- `AMLLyricPanel.en.jsx`：英文版插件本体（AI 翻译；独立单文件，功能与中文版一致）
- `README.md`：中英文使用说明（同页同时显示；英文为 AI 翻译）
- `LICENSE`：AGPL-3.0-only
- `THIRD_PARTY_NOTICES.md`：中英文第三方来源与许可（同页同时显示；说明文字的英文为 AI 翻译，MIT 许可原文除外）

### 声明

本项目是独立项目，与 AMLL 项目及其维护者无隶属、合作或背书关系。第三方来源与许可见 [第三方声明](THIRD_PARTY_NOTICES.md)（同页提供英文）。

## English

> **AI development notice:** All code in this project was developed by AI. Review it before use.
>
> **AI translation notice:** The English panel `AMLLyricPanel.en.jsx` is an AI translation of the Chinese edition. The English section on this page is also an AI translation of the Chinese section. The Chinese text is the source text. If anything is ambiguous or inconsistent, the Chinese section prevails.

An After Effects ScriptUI lyric animation panel: import lyrics, then generate editable AE lyric layers and keyframes in the AMLL / Apple Music style.

### Installation

1. Choose an edition: download [AMLLyricPanel.en.jsx](AMLLyricPanel.en.jsx) for English, or [AMLLyricPanel.jsx](AMLLyricPanel.jsx) for Chinese.
2. Copy the chosen file into After Effects' `ScriptUI Panels` folder. Restart AE, then open it from the Window menu.

### Quick Start

1. On the Lyrics tab, click Import Lyrics… and choose a lyric file.
2. Click Select All, then click Generate Lyrics.
3. The panel generates lyric animation for the current composition using the default preset. Adjust settings and click Apply Changes to update the existing layers.

### Features

- Per-character effects: karaoke wipe, per-character float, per-character emphasis, and long-note glow.
- Layout: position / scale spring animation, depth blur, auto-wrap, alignment, and interlude dots.
- Lyric types: translation, harmony, ruby (phonetic guides), and duet.

### Supported Lyric Formats

TTML, LRC, Enhanced LRC (A2), SPL, SRT, WebVTT, ASS / SSA, YRC, plaintext QRC, LYS, LYL, and LQE.

Formats are detected automatically from file content and extension. Only plaintext lyrics are read; encrypted files are not decrypted.

### Files

- `AMLLyricPanel.jsx`: Chinese-edition plugin (single file; all runtime code is inlined)
- `AMLLyricPanel.en.jsx`: English-edition plugin (AI translation; a separate single file with the same functionality as the Chinese edition)
- `README.md`: Bilingual documentation (Chinese and English are shown together on this page; the English section is an AI translation)
- `LICENSE`: AGPL-3.0-only
- `THIRD_PARTY_NOTICES.md`: Bilingual third-party sources and licenses (both languages are shown on the same page; the English explanatory text is an AI translation, while the MIT license text is reproduced verbatim)

### Notices

This is an independent project and is not affiliated with, partnered with, or endorsed by the AMLL project or its maintainers. For third-party sources and licenses, see [Third-Party Notices](THIRD_PARTY_NOTICES.md) (Chinese and English are shown together on that page).
