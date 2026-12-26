export const REVIEW_QUALITIES = ["again", "hard", "good", "easy"] as const;

export const DIFFICULTIES = ["NORMAL", "HARD", "VERY_HARD"] as const;

export const TRACK_STATUSES = [
  "UNLEARNT",
  "INTENSIVE",
  "ANALYSIS",
  "SHADOWING",
  "SPEED_SHADOWING",
  "PARAPHRASE",
  "LEARNT",
] as const;

export type TrackStatus = (typeof TRACK_STATUSES)[number];

export const DEFAULT_TRACK_STATUS: TrackStatus = "INTENSIVE";

export const TRACK_STATUS_LABELS: Record<TrackStatus, string> = {
  UNLEARNT: "未学习",
  INTENSIVE: "精听",
  ANALYSIS: "分析",
  SHADOWING: "Shadowing",
  SPEED_SHADOWING: "倍速 Shadowing",
  PARAPHRASE: "Paraphrase",
  LEARNT: "已学习",
};

export const TRACK_STATUS_DISPLAY: Record<
  TrackStatus,
  { label: string; textClass: string; bgClass: string; dotClass: string }
> = {
  UNLEARNT: {
    label: TRACK_STATUS_LABELS.UNLEARNT,
    textClass: "text-muted-foreground",
    bgClass: "bg-muted-foreground/10",
    dotClass: "bg-muted-foreground",
  },
  INTENSIVE: {
    label: TRACK_STATUS_LABELS.INTENSIVE,
    textClass: "text-primary",
    bgClass: "bg-primary/10",
    dotClass: "bg-primary",
  },
  ANALYSIS: {
    label: TRACK_STATUS_LABELS.ANALYSIS,
    textClass: "text-warning-text",
    bgClass: "bg-warning/10",
    dotClass: "bg-warning",
  },
  SHADOWING: {
    label: TRACK_STATUS_LABELS.SHADOWING,
    textClass: "text-chart-4",
    bgClass: "bg-chart-4/10",
    dotClass: "bg-chart-4",
  },
  SPEED_SHADOWING: {
    label: TRACK_STATUS_LABELS.SPEED_SHADOWING,
    textClass: "text-chart-7",
    bgClass: "bg-chart-7/10",
    dotClass: "bg-chart-7",
  },
  PARAPHRASE: {
    label: TRACK_STATUS_LABELS.PARAPHRASE,
    textClass: "text-chart-6",
    bgClass: "bg-chart-6/10",
    dotClass: "bg-chart-6",
  },
  LEARNT: {
    label: TRACK_STATUS_LABELS.LEARNT,
    textClass: "text-success-text",
    bgClass: "bg-success/10",
    dotClass: "bg-success",
  },
};

export const TRACK_STATUS_OPTIONS = TRACK_STATUSES.map((status) => ({
  value: status,
  ...TRACK_STATUS_DISPLAY[status],
}));

export function isTrackStatus(status: string): status is TrackStatus {
  return TRACK_STATUSES.includes(status as TrackStatus);
}

export function getTrackStatusDisplay(status: string) {
  return isTrackStatus(status)
    ? TRACK_STATUS_DISPLAY[status]
    : TRACK_STATUS_DISPLAY[DEFAULT_TRACK_STATUS];
}

export const STUDY_MODES = ["LISTENING", "SHADOWING", "REVIEW"] as const;
