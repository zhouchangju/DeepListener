# DeepListener 项目待办事项 (TODO)

> Lightweight backlog note. This is not the source of truth for current implementation; start from [docs/README.md](./README.md) for current docs and use issue/plan docs for active execution.

## ✅ 已完成 (Done)
- [x] **多 Provider 支持**：Deepgram, OpenAI, Google。
- [x] **网络代理修复**：Node.js `undici` 代理方案。
- [x] **交互重构**：右键平移、滚轮缩放、智能圈选。
- [x] **Shadowing v2**：双波形对比、内存切片、流程优化。
- [x] **归档系统**：软删除素材。
- [x] **盲听模式**：文本模糊开关。
- [x] **变速播放**：0.5x - 2.0x 播放速度控制。
- [x] **难度分级**：笔记支持 `Normal` / `Hard` / `Very Hard` 标注。
- [x] **已学状态**：素材支持标记为 "Is Learnt"。
- [x] **复习系统 (FSRS)**：已接入 FSRS-4.5，并对 `Again` / `Hard` 做 5 分钟 / 15 分钟重学。
- [x] **素材笔记**：Track 级别的全局笔记 (支持 Markdown)。
- [x] **分类标签**：素材支持 `TrackType` / `TrackTopic` 元数据管理与筛选。
- [x] **学习状态流**：扩展已学状态为精听/分析/Shadowing/Paraphrase等多种状态。
- [x] **Analytics 面板**：TOEFL 倒计时、状态分布环形图、进度条。
- [x] **Shadowing 增强**：进度显示、循环播放、打断机制优化、下一句自动重置。
- [x] **练习页编辑**：支持在播放页直接修改 Track 标题和元数据。
- [x] **Shadowing 内部 Capture**：跟读模式下可直接打开笔记/收藏入口。
- [x] **导出增强**：支持按到期、Track、过滤条件导出音频，并支持导出 Vault 文本笔记。
- [x] **导入视频**：支持单文件导入 MP4/WebM、提取音轨、优先读取内嵌字幕并在练习页同步播放。

## 🚀 托福/C1 进阶功能 (New Ideas A2->C1)
- [ ] **语境生词本 (Contextual Audio Vocab)**: 关联单词与 3-5秒音频切片，支持“只听声音”猜词复习模式。
- [ ] **智能挖空模式 (AI Cloze)**: 在已实现的本地逐句 Dictation 输入/对比基础上，评估是否需要 AI 自动选择挖空词；这是独立的未来能力，不能与现有 Dictation 混为一谈。
- [ ] **AI 托福出题官 (AI Examiner)**: 利用 AI 分析全文，自动生成托福格式选择题（主旨/细节/推断）及逻辑大纲。
- [ ] **口语/跟读 AI 评分 (Speaking Assessment)**: ASR 识别对比 Shadowing 录音与原文准确率，分析语速与停顿。

## 🚧 待解决/优化 (Pending)
- [ ] **PWA 安装**：Android 局域网 http 环境下无法显示图标 (需 HTTPS)。
- [ ] **波形圈选偶发异常**：虽然已修复大部分，但在极快操作下仍有微小概率出现选区漂移。
- [ ] **Desktop 打包器安全升级**：在下一次生成 macOS 安装包前，将 `electron-builder` 25 隔离升级到 26.15.3+，并在真实 macOS arm64 上验证 `.app`、DMG、启动、签名和公证；当前 12 项审计告警均位于仅供打包使用的 devDependency 链，应用运行时审计为 0。
- [ ] **媒体命令层迁移**：`fluent-ffmpeg` 已被上游弃用；用显式 `ffmpeg`/`ffprobe` 进程封装替换前，需覆盖导入、字幕探测、导出、超时、退出码和路径转义回归。
- [ ] **跨主机时区契约**：当前日期筛选和 Dashboard 使用运行所在设备的本地日历日，适合本机/桌面模式；若支持服务端与浏览器处于不同时区的远程部署，需引入明确的用户 IANA 时区并贯穿查询、聚合和 UI。
- [ ] **构建链小版本验收**：下一次允许执行冷生产构建时，评估 `lightningcss-wasm` 1.33.x，并与 standalone 边界审计一起验证；不要仅更新锁文件后宣称完成。

## 📅 未来规划 (Roadmap)
- [ ] **复习策略调优**：继续微调 FSRS 参数、队列策略与复习统计。
- [ ] **移动端适配优化**：针对手机触摸屏优化波形拖拽手感。
- [ ] **数据云同步**：迁移至 Supabase。

## 🖥️ 桌面发行计划（Active Initiative）

方向已确定为 Electron 桌面壳层 + 复用现有 Next.js/Prisma 核心：先验证 macOS Apple Silicon，再进入签名/公证的 macOS beta，最后复用平台无关层支持 Windows x64。Server 版本继续保留。

本文件不复制数百条执行任务，以免产生两个不一致的任务源：

- 产品范围与验收口径：[desktop-client-prd.md](./desktop-client-prd.md)
- OpenSpec 变更入口：[proposal.md](../openspec/changes/desktop-first-distribution/proposal.md)
- 细粒度依赖、并行 lane、文件所有权与验证：[tasks.md](../openspec/changes/desktop-first-distribution/tasks.md)

---
*Last Updated: 2026-08-12*
