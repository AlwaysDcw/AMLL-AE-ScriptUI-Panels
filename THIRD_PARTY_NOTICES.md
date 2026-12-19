# 第三方声明 / Third-Party Notices

[中文](#中文) · [English](#english)

## 中文

> **AI 开发声明：本项目全部代码由 AI 开发，使用前请自行审阅。**
>
> **英文版说明：** 本文件的英文部分由 AI 翻译，中文为原文；如译文有歧义，以中文版为准。文末 MIT 许可原文保持英文，不属于 AI 翻译。

本项目是独立项目，与 AMLL 项目及其维护者无隶属、合作或背书关系。

### AMLL — Apple Music-like Lyrics

- 来源：[amll-dev/applemusic-like-lyrics](https://github.com/amll-dev/applemusic-like-lyrics)
- 许可：AGPL-3.0-only
- 说明：部分歌词动效、布局、TTML 处理与 Spring 封装移植或改编自 AMLL，并改写为 ES3 / ExtendScript 以适配 After Effects。相关版权归 AMLL 项目作者及贡献者所有，对应源码随插件提供。

### pushkine — 解析式弹簧解算器

- 来源：[`pushkine/spring.ts` gist](https://gist.github.com/pushkine/1b595fda102bec88e012c4e4c0cd6d1a)
- 许可：MIT
- 说明：`solveSpring` 源自 pushkine 的 `spring.ts`，经 AMLL 修改后由本项目翻译为 ES3，内联于 `AMLLyricPanel.jsx` 与英文版 `AMLLyricPanel.en.jsx`。MIT 许可仅适用于该部分；本项目其余代码按 AGPL-3.0-only 发布。完整 MIT 许可原文见文末。

## English

> **AI development notice:** All code in this project was developed by AI. Review it before use.
>
> **AI translation notice:** The English section of this notice is an AI translation of the Chinese section. The Chinese text is the source text; if the translation is ambiguous, the Chinese section prevails. The MIT license text at the end of this file is reproduced verbatim in its original English and is not an AI translation.

This project is an independent project and is not affiliated with, partnered with, or endorsed by the AMLL project or its maintainers.

### AMLL — Apple Music-like Lyrics

- Source: [amll-dev/applemusic-like-lyrics](https://github.com/amll-dev/applemusic-like-lyrics)
- License: AGPL-3.0-only
- Notes: Some lyric motion effects, layout, TTML handling, and the Spring wrapper were ported from or adapted from AMLL and rewritten for ES3 / ExtendScript to work in After Effects. Copyright remains with the AMLL project authors and contributors. The corresponding source is provided with the plugin.

### pushkine — Analytic Spring Solver

- Source: [`pushkine/spring.ts` gist](https://gist.github.com/pushkine/1b595fda102bec88e012c4e4c0cd6d1a)
- License: MIT
- Notes: `solveSpring` originates from pushkine's `spring.ts`, was modified by AMLL, and was translated to ES3 by this project. It is inlined in `AMLLyricPanel.jsx` and the English edition `AMLLyricPanel.en.jsx`. The MIT license applies only to this part; the rest of this project is released under AGPL-3.0-only. The full MIT license text appears at the end of this file.

## MIT License (original text)

```text
MIT License

Copyright (c) pushkine

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
