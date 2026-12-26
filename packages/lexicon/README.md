# DeepListener 离线词典

父组件传入 `course` 和 `term`。输入框、词形和同族词按钮通过 `onTerm` 改变选词。“加入复习”把选中的原文去掉首尾空格后交给 `onSave`。组件不存学习记录。朗读只选浏览器标明 `localService` 的英语语音。

## 重建数据

在此包目录中，用本地 english-root-map 仓库重建。已生成的数据随包提供，运行应用无需源仓库。

```sh
npm run extract -- /path/to/english-root-map
npm test
```

本次来源为 english-root-map 的 `1d9502412148ebc11954a60902fb7c85b94ec5ea`。抽取脚本保留以下内容。

- `data/courses.json` 和 `data/discipline.json` 中 CS6750、CS7646 的词头、词性、中文课程义、词形及搭配。
- `data/root-extra.json` 的现代词族与成员释义。分组用于比较用法，部分成员是复合词或屈折形式。
- `data/general.json` 中的前 1,000 个日常词元、`scripts/general-glosses.txt` 人工词表、课程及词族成员对应的通用词条，以及常用问候语。保留词形，去掉排名。

课程和词族释义由 english-root-map 编写。通用词数据来自 Robyn Speer 的 wordfreq、Brad Jascob 的 LemmInflect 和 Linwei 的 ECDICT。词频衍生部分沿用 CC BY-SA 4.0。分发时保留 [数据来源和许可声明](./NOTICES.md)，包括 Princeton WordNet 3.0 许可。上游制作方法见源仓库的 `docs/general.md`、`docs/roots-extra.md` 和 `docs/courses.md`。

## 补充词典

课程词义、已有词形与词族优先。补充词典按首字母分组，点词时才展开相应分组。美式音标优先显示所选词形，只有原形可用时标为「词条美音」。本机朗读依赖浏览器语音库，可能采用不同口音。通用词典不能判断特定上下文的唯一正确译法。

运行 `python3 build-supplement.py <目录>` 从公开的 [ECDICT](https://github.com/skywind3000/ECDICT) 的 ecdict.csv 和 [ipa-dict](https://github.com/open-dict-data/ipa-dict) 的 data/en_US.txt 重建 supplement.json。目录中需有这两个文件。人工补充和术语读音在 teaching.json。生成过程不需要课文、个人进度或外部推理。保留[补充词典许可](./SUPPLEMENT-LICENSES.md)。
