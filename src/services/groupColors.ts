import type { GroupColorId } from "../types";

export interface GroupColorMeta {
  id: GroupColorId;
  labelKey:
    | "默认色"
    | "灰色"
    | "棕色"
    | "橙色"
    | "黄色"
    | "绿色"
    | "蓝色"
    | "紫色"
    | "粉色"
    | "红色";
  swatch: string;
}

export const GROUP_COLORS: readonly GroupColorMeta[] = [
  { id: "default", labelKey: "默认色", swatch: "#94a3b8" },
  { id: "gray", labelKey: "灰色", swatch: "#787774" },
  { id: "brown", labelKey: "棕色", swatch: "#9f6b53" },
  { id: "orange", labelKey: "橙色", swatch: "#d9730d" },
  { id: "yellow", labelKey: "黄色", swatch: "#dfab01" },
  { id: "green", labelKey: "绿色", swatch: "#0f7b6c" },
  { id: "blue", labelKey: "蓝色", swatch: "#2383e2" },
  { id: "purple", labelKey: "紫色", swatch: "#9065b0" },
  { id: "pink", labelKey: "粉色", swatch: "#ad1a72" },
  { id: "red", labelKey: "红色", swatch: "#e03e3e" },
] as const;

const GROUP_COLOR_MAP: Record<GroupColorId, GroupColorMeta> = GROUP_COLORS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<GroupColorId, GroupColorMeta>,
);

export function normalizeGroupColor(value?: string | null): GroupColorId {
  if (!value) return "default";
  const normalized = value.trim().toLowerCase();
  if (normalized in GROUP_COLOR_MAP) {
    return normalized as GroupColorId;
  }
  return "default";
}

export function groupColorSwatch(value?: string | null): string {
  return GROUP_COLOR_MAP[normalizeGroupColor(value)].swatch;
}
