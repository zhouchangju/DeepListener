import type { Prisma } from "@prisma/client";
import { endOfLocalDate, startOfLocalDate } from "@/lib/local-day";

interface FilteredTracksWhereOptions {
  trackType?: string;
  trackTopic?: string;
  dateFrom?: string;
  dateTo?: string;
  isArchived?: boolean;
}

export function buildFilteredTracksWhere({
  trackType,
  trackTopic,
  dateFrom,
  dateTo,
  isArchived,
}: FilteredTracksWhereOptions): Prisma.TrackWhereInput {
  const where: Prisma.TrackWhereInput = {
    isArchived: isArchived ?? false,
  };

  if (trackType) {
    where.trackType = trackType;
  }

  if (trackTopic) {
    where.trackTopic = trackTopic;
  }

  if (dateFrom || dateTo) {
    const createdAt: Prisma.DateTimeFilter = {};

    if (dateFrom) {
      createdAt.gte = startOfLocalDate(dateFrom) ?? undefined;
    }

    if (dateTo) {
      createdAt.lte = endOfLocalDate(dateTo) ?? undefined;
    }

    where.createdAt = createdAt;
  }

  return where;
}
