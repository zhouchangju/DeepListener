# 用 Calm Slate 开发 DeepListener 界面

先看[资料库](../src/app/library/page.tsx)和[课程目录](../src/app/courses/CourseStudio.tsx)。启动 `npm run dev`，打开 `/dev/design-system` 查看实际控件、切换明暗模式、试调主题。试调只作用于展示区，刷新后恢复。生产环境应返回 404。

## 找到修改入口

| 要改的内容 | 唯一维护位置 |
| --- | --- |
| 浅色和深色的背景、文字、主色、状态、图表和阴影 | [calm-slate.css](../packages/design-system/themes/calm-slate.css) |
| 字体、圆角、间距、控件高度、动效、派生变量和减少动态效果 | [foundations.css](../packages/design-system/tokens/foundations.css) |
| 跨端控件反馈、容器、卡片和弹窗样式 | [components.css](../packages/design-system/components.css) |
| 页面、标题、区块、筛选、保存状态、错误、空态与学习工作区 | [patterns.tsx](../packages/design-system/patterns.tsx) |
| 桌面按钮、卡片、表单、对话框、标签页、提示和进度条 | [src/components/ui](../src/components/ui/) |
| Tailwind 语义工具类映射 | [globals.css](../src/app/globals.css) |
| Pocket 安全区域、触控布局和系统主题 | [app.css](../apps/pocket/src/app.css) 和 [app.tsx](../apps/pocket/src/app.tsx) |
| 开发展示样例 | [Gallery.tsx](../src/app/dev/design-system/Gallery.tsx) |

## 修改风格

1. 调整品牌时，同时检查两种主题的 `--primary` 和 `--primary-foreground`。焦点、选中背景、图表主色从主色派生。次级文字使用 `--muted-foreground`，弱背景使用 `--muted`。
2. 调整形状时，先改 `--radius`。按钮和卡片分别使用 `--radius-control` 和 `--radius-card`。圆形、进度条端点和胶囊标签可以保留几何形状。
3. 调整密度时修改 `--page-padding`、`--section-gap`、`--card-padding` 和 `--control-height`。保留手机触控高度和窄屏布局。
4. 调整反馈时修改 `--duration-fast`、`--duration-normal`、`--ease-standard` 和 `--press-scale`。在系统减少动态效果时检查动画和键盘焦点。
5. 调整图表时，SVG 直接引用语义变量。Canvas 用[波形主题适配器](../src/components/feature/audio-player/wave-theme.ts)解析颜色。用户笔记选色属于学习内容，保持原值。

## 新增页面

- Next.js 从 `@deeplistener/design-system` 导入 Page 和 PageHeader，操作放进 actions。使用 Button 的 default、outline、ghost、destructive 等变体。链接用 Button asChild。异步提交用 loading 禁止重复点击并显示操作中的文案。
- 跨端原生主按钮使用 `<button type="button" className="dl-button" data-variant="default">`。表单确认按钮保留 `type="submit"`。共享模块不再各自实现 `.primary` 或 `:global(.dark)`。
- 对标准选项卡使用 Tabs，保留方向键、Home 和 End。独立筛选按钮用 aria-pressed。图标按钮需要可访问名称。对话框必须能通过键盘关闭并恢复焦点，忙碌状态下保留防误关逻辑。
- 保存、重试和冲突由业务层决定。SaveStatus 负责展示。失败和冲突不能显示成已保存。
- 共享学习模块只依赖 React、共享包和宿主注入的能力。宿主各自引入一次 `@deeplistener/design-system/styles.css`。共享模块通过 CSS Modules 使用相同的变量，禁止导入 Next.js 或桌面的路径别名。
- 版式按任务选择。文章和字幕可使用 `--font-reading` 和 `--font-reading-zh`，界面标题用 `--font-ui`。媒体画布、笔记、词典和安全区保留各自的布局约束。

## 验证

1. 运行 `npm run design:check`。该检查随 `test:ci` 运行，检查原始色值、Tailwind 固定色阶、共享变量覆盖、CSS 变量引用和固定像素圆角。它无法判断所有控件的语义是否正确。
2. 使用本机 Chrome 和 Node 22，停止本仓库的开发服务后运行 `npm run design:visual`。脚本启动独立的本机服务，创建临时数据库、合成课节和浏览器配置。它会重建 Pocket，拦截导师和 Symphony 请求，禁用测试配置中的 Service Worker，并模拟一次保存失败。不要改成连接学习者的服务。
3. 在 `.tmp/design-visual/development/` 查看截图。自动断言会比较资料库与课程目录的标题和主按钮，检查明暗模式、窄屏溢出、减少动效、保存重试、弹窗、跨端主色和圆角。截图用于人工复核，不包含逐像素通过标准。
4. 运行 `npm run verify`。通过后运行 `npm run design:visual -- --production` 检查生产页面与开发入口隔离。生产截图位于 `.tmp/design-visual/production/`。网页回归不覆盖原生 Android 权限和设备手感。
