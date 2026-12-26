# 课程写作

题库来自句间 Sentence Studio 的 `src/data/omscs/hci-workshop.json` 和 `ml4t-workshop.json`。每门课保留 20 个虚构案例的编号、标题、背景、数据表、句型与例句、段落题与核对要点。未引入个人学习记录或正式课程作业。

造句按句型和例句顺序展开，段落题按原序配对核对要点，沿用 `src/lib/studio/workshops.ts` 的题目组织方法。读表练习沿用 `src/components/studio/WorkshopDesk.tsx` 的案例与图表并读方式。随课案例由宿主通过 `lesson.writing` 提供。

宿主按课节保存 `progress.fields`。每题用独立的 `draft`、`first` 和 `retry` 字段保留草稿、提交时的首答和后续改写。首次提交至少需要三个英文单词。讲评仅用于自行比对，不作正确性评分。
