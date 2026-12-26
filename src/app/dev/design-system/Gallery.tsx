"use client";

import { useState, type CSSProperties } from "react";
import {
  Page,
  PageHeader,
  Section,
  FilterBar,
  EmptyState,
  ErrorState,
  SaveStatus,
  WorkspaceLayout,
} from "@deeplistener/design-system";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input, Select } from "@/components/ui/fields";
import { Tabs } from "@/components/ui/tabs";
import { Tooltip } from "@/components/ui/tooltip";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";

const samples = [
  "primary",
  "foreground",
  "muted-foreground",
  "border",
  "accent",
  "success",
  "warning",
  "destructive",
  "chart-4",
  "chart-6",
];

export default function Gallery() {
  const [view, setView] = useState("controls");
  const [custom, setCustom] = useState(false);
  const [failed, setFailed] = useState(true);
  const overrides = custom
    ? ({
        "--primary": "var(--chart-4)",
        "--radius": "1rem",
        "--duration-fast": "400ms",
      } as CSSProperties)
    : undefined;
  return (
    <Page data-theme="preview" style={overrides}>
      <PageHeader
        title="Calm Slate"
        description="使用导航切换明暗主题。试调仅影响本页，刷新后还原。"
        actions={
          <Button variant="outline" aria-pressed={custom} onClick={() => setCustom(!custom)}>
            {custom ? "还原默认值" : "试调主色、圆角和动效"}
          </Button>
        }
      />
      <Section title="颜色与排版">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
          {samples.map((name) => (
            <div key={name} className="text-xs">
              <div
                className="mb-2 h-10 rounded-md border"
                style={{ backgroundColor: `var(--${name})` }}
              />
              {name}
            </div>
          ))}
        </div>
        <p className="mt-5 text-muted-foreground">辅助说明 · 12 / 18 分钟</p>
        <p className="my-3 text-lg [font-family:var(--font-reading)]">
          Reading sample · Learning by listening.
        </p>
      </Section>
      <Section title="组件和页面状态">
        <Tabs
          label="组件示例"
          items={[
            { id: "controls", label: "控件" },
            { id: "states", label: "状态" },
          ]}
          value={view}
          onChange={setView}
        >
          {view === "controls" ? (
            <>
              <FilterBar>
                <Input type="search" aria-label="搜索" placeholder="查找课节" />
                <Select aria-label="课程">
                  <option>全部课程</option>
                  <option>HCI</option>
                </Select>
              </FilterBar>
              <WorkspaceLayout
                sidebar={
                  <div className="dl-card space-y-4">
                    <Badge>精读</Badge>
                    <Textarea aria-label="笔记" placeholder="本课笔记" />
                    <SaveStatus>本机已保存</SaveStatus>
                  </div>
                }
              >
                <Card>
                  <CardHeader>
                    <CardTitle>学习进度</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <Progress aria-label="播放进度" value={60} />
                    <div className="flex flex-wrap items-center gap-3">
                      <Button onClick={() => toast.success("已完成")}>继续学习</Button>
                      <Button variant="secondary" disabled>
                        已禁用
                      </Button>
                      <Button loading>保存中</Button>
                      <Tooltip label="快捷提示">
                        <Button variant="ghost">提示</Button>
                      </Tooltip>
                      <Dialog>
                        <DialogTrigger asChild>
                          <Button variant="outline">查看对话框</Button>
                        </DialogTrigger>
                        <DialogContent>
                          <DialogTitle>操作确认</DialogTitle>
                          <DialogDescription>按 Esc 关闭，焦点会回到刚才的按钮。</DialogDescription>
                        </DialogContent>
                      </Dialog>
                    </div>
                  </CardContent>
                </Card>
              </WorkspaceLayout>
            </>
          ) : (
            <div className="mt-6 space-y-4">
              <Skeleton className="h-14" />
              <EmptyState>暂无待复习的内容</EmptyState>
              <ErrorState>其他窗口已修改，请先导出再刷新。</ErrorState>
              <SaveStatus warning={failed} onRetry={() => setFailed(false)}>
                {failed ? "保存失败，点击重试" : "本机已保存"}
              </SaveStatus>
            </div>
          )}
        </Tabs>
      </Section>
    </Page>
  );
}
