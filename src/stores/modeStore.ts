import { create } from "zustand";
import type {
  AppIconId,
  AppIconPresetId,
  CalendarFocusEdgeMode,
  CalendarFocusStyle,
  CalendarHoverBackdrop,
  GalleryFeedConfig,
  RemoteGalleryItem,
  WindowMode,
} from "../types";
import {
  apiGetAlwaysOnTop,
  apiGetAppIcon,
  apiGetWindowMode,
  apiIsMainMaximized,
  apiListenAlwaysOnTop,
  apiListenAppIcon,
  apiListenWindowMode,
  apiMinimizeMain,
  apiSetAlwaysOnTop,
  apiSetAppIcon,
  apiSetWindowMode,
  apiToggleMaximizeMain,
} from "../services/tauriApi";
import {
  DEFAULT_APP_ICON_ID,
  presetIconDataUrl,
  rasterizeIconDataUrl,
  readFileAsDataUrl,
  resolveAppIconDataUrl,
  syncDocumentFavicon,
  validateCustomIconFile,
} from "../services/appIcons";

const FOCUS_STYLE_KEY = "sticky_calendar_focus_style";
const FOCUS_SIZE_KEY = "sticky_calendar_focus_size";
const FOCUS_ZOOM_LINKED_KEY = "sticky_calendar_focus_zoom_linked";
const FOCUS_ZOOM_KEY = "sticky_calendar_focus_zoom";
const FOCUS_EDGE_MODE_KEY = "sticky_calendar_focus_edge_mode";
const HOVER_SCALE_KEY = "sticky_calendar_hover_scale";
const HOVER_BACKDROP_KEY = "sticky_calendar_hover_backdrop";
const HOVER_CARD_ENABLED_KEY = "sticky_calendar_hover_card_enabled";
const GALLERY_CONFIG_KEY = "sticky_gallery_config";
const REMOTE_GALLERY_CACHE_KEY = "sticky_gallery_remote_cache";

export interface RemoteGalleryCache {
  key: string;
  items: RemoteGalleryItem[];
  activeIndex: number;
}

export function galleryConfigCacheKey(config: GalleryFeedConfig): string {
  return JSON.stringify({
    source: config.source,
    wallhavenQuery: config.wallhavenQuery,
    wallhavenTags: config.wallhavenTags,
    pinterestBoardUrl: config.pinterestBoardUrl,
    unsplashQuery: config.unsplashQuery,
    proxyUrl: config.proxyUrl,
  });
}

const DEFAULT_WALLHAVEN_TAGS = ["minimalism", "anime", "cyberpunk", "landscape"];

const DEFAULT_GALLERY_CONFIG: GalleryFeedConfig = {
  source: "local",
  wallhavenQuery: "minimalism",
  wallhavenTags: DEFAULT_WALLHAVEN_TAGS,
  pinterestBoardUrl: "",
  unsplashQuery: "minimal workspace",
  unsplashAccessKey: "",
  proxyUrl: "",
};

function clampFocusSize(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.round(Math.max(0.65, Math.min(1.45, value)) * 100) / 100;
}

function clampFocusZoom(value: number): number {
  if (!Number.isFinite(value)) return 1.42;
  return Math.round(Math.max(1.15, Math.min(2.2, value)) * 100) / 100;
}

function clampHoverScale(value: number): number {
  if (!Number.isFinite(value)) return 1.55;
  return Math.round(Math.max(1, Math.min(1.85, value)) * 100) / 100;
}

function readSavedFocusStyle(): CalendarFocusStyle {
  try {
    const raw = window.localStorage.getItem(FOCUS_STYLE_KEY);
    if (raw === "smooth" || raw === "mosaic" || raw === "off") return raw;
  } catch {
    // Ignore storage unavailability in headless or restricted contexts.
  }
  return "smooth";
}

function readSavedFocusEdgeMode(): CalendarFocusEdgeMode {
  try {
    const raw = window.localStorage.getItem(FOCUS_EDGE_MODE_KEY);
    if (raw === "adjacent" || raw === "padding") return raw;
  } catch {
    // Ignore storage unavailability.
  }
  return "adjacent";
}

function readSavedFocusZoomLinked(): boolean {
  try {
    const raw = window.localStorage.getItem(FOCUS_ZOOM_LINKED_KEY);
    if (raw === "false") return false;
    if (raw === "true") return true;
  } catch {
    // Ignore storage unavailability.
  }
  return true;
}

function readSavedFocusZoom(): number {
  try {
    const raw = window.localStorage.getItem(FOCUS_ZOOM_KEY);
    if (raw !== null) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) return clampFocusZoom(parsed);
    }
  } catch {
    // Ignore storage unavailability.
  }
  return 1.42;
}

function readSavedFocusSize(): number {
  try {
    const raw = window.localStorage.getItem(FOCUS_SIZE_KEY);
    if (raw !== null) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) return clampFocusSize(parsed);
    }
  } catch {
    // Ignore storage unavailability.
  }
  return 1;
}

function readSavedHoverScale(): number {
  try {
    const raw = window.localStorage.getItem(HOVER_SCALE_KEY);
    if (raw !== null) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) return clampHoverScale(parsed);
    }
  } catch {
    // Ignore storage unavailability.
  }
  return 1.55;
}

function readSavedHoverBackdrop(): CalendarHoverBackdrop {
  try {
    const raw = window.localStorage.getItem(HOVER_BACKDROP_KEY);
    if (raw === "gallery" || raw === "sky" || raw === "peach" || raw === "classic") return raw;
  } catch {
    // Ignore storage unavailability.
  }
  return "gallery";
}

function readSavedHoverCardEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(HOVER_CARD_ENABLED_KEY);
    if (raw === "false") return false;
    if (raw === "true") return true;
  } catch {
    // Ignore storage unavailability.
  }
  return true;
}

function readSavedGalleryConfig(): GalleryFeedConfig {
  try {
    const raw = window.localStorage.getItem(GALLERY_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GalleryFeedConfig>;
      const source =
        parsed.source === "wallhaven" ||
        parsed.source === "pinterest" ||
        parsed.source === "unsplash" ||
        parsed.source === "local"
          ? parsed.source
          : "local";
      const tags = Array.isArray(parsed.wallhavenTags)
        ? parsed.wallhavenTags
            .filter((t): t is string => typeof t === "string" && t.trim().length > 0)
            .map((t) => t.trim())
        : DEFAULT_WALLHAVEN_TAGS;
      return {
        source,
        wallhavenQuery: typeof parsed.wallhavenQuery === "string" ? parsed.wallhavenQuery : DEFAULT_GALLERY_CONFIG.wallhavenQuery,
        wallhavenTags: tags,
        pinterestBoardUrl: typeof parsed.pinterestBoardUrl === "string" ? parsed.pinterestBoardUrl : "",
        unsplashQuery: typeof parsed.unsplashQuery === "string" ? parsed.unsplashQuery : DEFAULT_GALLERY_CONFIG.unsplashQuery,
        unsplashAccessKey: typeof parsed.unsplashAccessKey === "string" ? parsed.unsplashAccessKey : "",
        proxyUrl: typeof parsed.proxyUrl === "string" ? parsed.proxyUrl : "",
      };
    }
  } catch {
    // Ignore malformed or unavailable storage.
  }
  return { ...DEFAULT_GALLERY_CONFIG };
}

function writeSavedFocusStyle(style: CalendarFocusStyle): void {
  try {
    window.localStorage.setItem(FOCUS_STYLE_KEY, style);
  } catch {
    // Ignore storage unavailability.
  }
}

function writeSavedFocusEdgeMode(mode: CalendarFocusEdgeMode): void {
  try {
    window.localStorage.setItem(FOCUS_EDGE_MODE_KEY, mode);
  } catch {
    // Ignore storage unavailability.
  }
}

function writeSavedFocusZoomLinked(linked: boolean): void {
  try {
    window.localStorage.setItem(FOCUS_ZOOM_LINKED_KEY, linked ? "true" : "false");
  } catch {
    // Ignore storage unavailability.
  }
}

function writeSavedFocusZoom(zoom: number): void {
  try {
    window.localStorage.setItem(FOCUS_ZOOM_KEY, String(zoom));
  } catch {
    // Ignore storage unavailability.
  }
}

function writeSavedFocusSize(size: number): void {
  try {
    window.localStorage.setItem(FOCUS_SIZE_KEY, String(size));
  } catch {
    // Ignore storage unavailability.
  }
}

function writeSavedHoverScale(scale: number): void {
  try {
    window.localStorage.setItem(HOVER_SCALE_KEY, String(scale));
  } catch {
    // Ignore storage unavailability.
  }
}

function writeSavedHoverCardEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(HOVER_CARD_ENABLED_KEY, enabled ? "true" : "false");
  } catch {
    // Ignore storage unavailability.
  }
}

function writeSavedHoverBackdrop(backdrop: CalendarHoverBackdrop): void {
  try {
    window.localStorage.setItem(HOVER_BACKDROP_KEY, backdrop);
  } catch {
    // Ignore storage unavailability.
  }
}

function writeSavedGalleryConfig(config: GalleryFeedConfig): void {
  try {
    window.localStorage.setItem(GALLERY_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage unavailability.
  }
}

function readSavedRemoteGalleryCache(): RemoteGalleryCache | null {
  try {
    const raw = window.localStorage.getItem(REMOTE_GALLERY_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RemoteGalleryCache>;
    if (typeof parsed.key !== "string" || !Array.isArray(parsed.items)) return null;
    const items = parsed.items.filter(
      (item): item is RemoteGalleryItem =>
        Boolean(item) && typeof item.id === "string" && typeof item.imageUrl === "string",
    );
    const activeIndex =
      typeof parsed.activeIndex === "number" && Number.isFinite(parsed.activeIndex) && items.length > 0
        ? Math.max(0, Math.min(items.length - 1, Math.floor(parsed.activeIndex)))
        : 0;
    return { key: parsed.key, items, activeIndex };
  } catch {
    return null;
  }
}

function writeSavedRemoteGalleryCache(cache: RemoteGalleryCache | null): void {
  try {
    if (!cache) {
      window.localStorage.removeItem(REMOTE_GALLERY_CACHE_KEY);
    } else {
      window.localStorage.setItem(REMOTE_GALLERY_CACHE_KEY, JSON.stringify(cache));
    }
  } catch {
    // Ignore storage unavailability.
  }
}

interface ModeState {
  mode: WindowMode;
  maximized: boolean;
  alwaysOnTop: boolean;
  appIconId: AppIconId;
  customIconDataUrl: string | null;
  appIconBusy: boolean;
  switching: boolean;
  error: string | null;
  calendarFocusStyle: CalendarFocusStyle;
  calendarFocusSize: number;
  calendarFocusZoomLinked: boolean;
  calendarFocusZoom: number;
  calendarFocusEdgeMode: CalendarFocusEdgeMode;
  calendarHoverScale: number;
  calendarHoverBackdrop: CalendarHoverBackdrop;
  calendarHoverCardEnabled: boolean;
  activeGalleryBackdropUrl: string | null;
  galleryConfig: GalleryFeedConfig;
  remoteGalleryCache: RemoteGalleryCache | null;
  lastActiveFocusStyle: "smooth" | "mosaic";
  connectWindowMode: () => () => void;
  setMode: (mode: WindowMode) => Promise<void>;
  setAlwaysOnTop: (pinned: boolean) => Promise<boolean>;
  toggleAlwaysOnTop: () => Promise<boolean>;
  selectAppIcon: (id: AppIconPresetId) => Promise<void>;
  useSavedCustomAppIcon: () => Promise<void>;
  uploadCustomAppIcon: (file: File) => Promise<void>;
  toggleMaximize: () => Promise<void>;
  minimize: () => Promise<void>;
  setCalendarFocusStyle: (style: CalendarFocusStyle) => void;
  setCalendarFocusSize: (size: number) => void;
  setCalendarFocusZoomLinked: (linked: boolean) => void;
  setCalendarFocusZoom: (zoom: number) => void;
  setCalendarFocusEdgeMode: (mode: CalendarFocusEdgeMode) => void;
  setCalendarHoverScale: (scale: number) => void;
  setCalendarHoverBackdrop: (backdrop: CalendarHoverBackdrop) => void;
  setCalendarHoverCardEnabled: (enabled: boolean) => void;
  setActiveGalleryBackdropUrl: (url: string | null) => void;
  setActiveGalleryBackdropBlob: (blob: Blob | null) => void;
  setRemoteGalleryCache: (key: string, items: RemoteGalleryItem[], activeIndex?: number) => void;
  setRemoteGalleryActiveIndex: (activeIndex: number) => void;
  updateGalleryConfig: (patch: Partial<GalleryFeedConfig>) => void;
  toggleCalendarFocus: () => void;
  toggleCalendarHoverCard: () => void;
  clearError: () => void;
}

export function createModeStore() {
  const initialFocusStyle = readSavedFocusStyle();
  const initialFocusSize = readSavedFocusSize();
  const initialFocusZoomLinked = readSavedFocusZoomLinked();
  const initialFocusZoom = readSavedFocusZoom();
  const initialFocusEdgeMode = readSavedFocusEdgeMode();
  const initialHoverScale = readSavedHoverScale();
  const initialHoverBackdrop = readSavedHoverBackdrop();
  const initialHoverCardEnabled = readSavedHoverCardEnabled();
  const initialGalleryConfig = readSavedGalleryConfig();
  const initialRemoteGalleryCache = readSavedRemoteGalleryCache();
  const initialActiveFocusStyle: "smooth" | "mosaic" =
    initialFocusStyle === "mosaic" ? "mosaic" : "smooth";
  let pinRevision = 0;
  let ownedGalleryBlobUrl: string | null = null;

  const revokeOwnedGalleryBlobUrl = () => {
    if (ownedGalleryBlobUrl && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(ownedGalleryBlobUrl);
    }
    ownedGalleryBlobUrl = null;
  };

  const applyResolvedFavicon = (iconId: AppIconId, customDataUrl: string | null) => {
    syncDocumentFavicon(resolveAppIconDataUrl(iconId, customDataUrl));
  };

  return create<ModeState>((set, get) => ({
    mode: "workspace",
    maximized: false,
    alwaysOnTop: false,
    appIconId: DEFAULT_APP_ICON_ID,
    customIconDataUrl: null,
    appIconBusy: false,
    switching: false,
    error: null,
    calendarFocusStyle: initialFocusStyle,
    calendarFocusSize: initialFocusSize,
    calendarFocusZoomLinked: initialFocusZoomLinked,
    calendarFocusZoom: initialFocusZoom,
    calendarFocusEdgeMode: initialFocusEdgeMode,
    calendarHoverScale: initialHoverScale,
    calendarHoverBackdrop: initialHoverBackdrop,
    calendarHoverCardEnabled: initialHoverCardEnabled,
    activeGalleryBackdropUrl: null,
    galleryConfig: initialGalleryConfig,
    remoteGalleryCache: initialRemoteGalleryCache,
    lastActiveFocusStyle: initialActiveFocusStyle,

    connectWindowMode: () => {
      let alive = true;
      let unlistenMode: (() => void) | null = null;
      let unlistenPin: (() => void) | null = null;
      let unlistenIcon: (() => void) | null = null;
      const startPinRevision = pinRevision;
      applyResolvedFavicon(get().appIconId, get().customIconDataUrl);
      void (async () => {
        try {
          const [cleanupMode, cleanupPin, cleanupIcon] = await Promise.all([
            apiListenWindowMode((nextMode) => {
              if (alive) set({ mode: nextMode, switching: false, error: null });
            }),
            apiListenAlwaysOnTop((pinned) => {
              pinRevision += 1;
              if (alive) set({ alwaysOnTop: pinned, error: null });
            }),
            apiListenAppIcon((iconState) => {
              if (alive) {
                set({
                  appIconId: iconState.iconId,
                  customIconDataUrl: iconState.customDataUrl,
                });
                applyResolvedFavicon(iconState.iconId, iconState.customDataUrl);
              }
            }),
          ]);
          if (!alive) {
            cleanupMode();
            cleanupPin();
            cleanupIcon();
            return;
          }
          unlistenMode = cleanupMode;
          unlistenPin = cleanupPin;
          unlistenIcon = cleanupIcon;
          const [mode, maximized, alwaysOnTop, iconState] = await Promise.all([
            apiGetWindowMode(),
            apiIsMainMaximized(),
            apiGetAlwaysOnTop(),
            apiGetAppIcon(),
          ]);
          if (alive) {
            set((state) => ({
              mode,
              maximized,
              alwaysOnTop: pinRevision === startPinRevision ? alwaysOnTop : state.alwaysOnTop,
              appIconId: iconState.iconId,
              customIconDataUrl: iconState.customDataUrl,
            }));
            applyResolvedFavicon(iconState.iconId, iconState.customDataUrl);
          }
        } catch (error) {
          if (alive) set({ error: error instanceof Error ? error.message : String(error) });
        }
      })();
      return () => {
        alive = false;
        unlistenMode?.();
        unlistenPin?.();
        unlistenIcon?.();
        unlistenMode = null;
        unlistenPin = null;
        unlistenIcon = null;
      };
    },

    setMode: async (target) => {
      if (get().switching || get().mode === target) return;
      set({ switching: true, error: null });
      try {
        const applied = await apiSetWindowMode(target);
        const maximized = applied === "workspace" ? await apiIsMainMaximized().catch(() => false) : false;
        set({ mode: applied, maximized, switching: false });
      } catch (error) {
        set({
          switching: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    },

    setAlwaysOnTop: async (pinned) => {
      pinRevision += 1;
      try {
        const applied = await apiSetAlwaysOnTop(pinned);
        set({ alwaysOnTop: applied, error: null });
        return applied;
      } catch (error) {
        set({ error: error instanceof Error ? error.message : String(error) });
        return get().alwaysOnTop;
      }
    },

    toggleAlwaysOnTop: async () => {
      return get().setAlwaysOnTop(!get().alwaysOnTop);
    },

    selectAppIcon: async (id) => {
      if (get().appIconBusy) return;
      set({ appIconBusy: true, error: null });
      try {
        const dataUrl = presetIconDataUrl(id);
        const { rgba128, rgba32 } = await rasterizeIconDataUrl(dataUrl);
        const saved = await apiSetAppIcon({
          iconId: id,
          customDataUrl: null,
          rgba128,
          rgba32,
        });
        set({
          appIconId: saved.iconId,
          customIconDataUrl: saved.customDataUrl ?? get().customIconDataUrl,
          appIconBusy: false,
        });
        applyResolvedFavicon(saved.iconId, saved.customDataUrl ?? get().customIconDataUrl);
      } catch (error) {
        set({
          appIconBusy: false,
          error: error instanceof Error ? error.message : String(error),
        });
        throw error;
      }
    },

    useSavedCustomAppIcon: async () => {
      const existing = get().customIconDataUrl;
      if (!existing || get().appIconBusy) return;
      set({ appIconBusy: true, error: null });
      try {
        const { rgba128, rgba32, previewDataUrl } = await rasterizeIconDataUrl(existing);
        const saved = await apiSetAppIcon({
          iconId: "custom",
          customDataUrl: previewDataUrl,
          rgba128,
          rgba32,
        });
        set({
          appIconId: saved.iconId,
          customIconDataUrl: saved.customDataUrl ?? previewDataUrl,
          appIconBusy: false,
        });
        applyResolvedFavicon(saved.iconId, saved.customDataUrl ?? previewDataUrl);
      } catch (error) {
        set({
          appIconBusy: false,
          error: error instanceof Error ? error.message : String(error),
        });
        throw error;
      }
    },

    uploadCustomAppIcon: async (file) => {
      const validationError = validateCustomIconFile(file);
      if (validationError) {
        throw new Error(validationError);
      }
      if (get().appIconBusy) return;
      set({ appIconBusy: true, error: null });
      try {
        const rawDataUrl = await readFileAsDataUrl(file);
        const { rgba128, rgba32, previewDataUrl } = await rasterizeIconDataUrl(rawDataUrl);
        const saved = await apiSetAppIcon({
          iconId: "custom",
          customDataUrl: previewDataUrl,
          rgba128,
          rgba32,
        });
        set({
          appIconId: saved.iconId,
          customIconDataUrl: saved.customDataUrl ?? previewDataUrl,
          appIconBusy: false,
        });
        applyResolvedFavicon(saved.iconId, saved.customDataUrl ?? previewDataUrl);
      } catch (error) {
        set({
          appIconBusy: false,
          error: error instanceof Error ? error.message : String(error),
        });
        throw error;
      }
    },

    toggleMaximize: async () => {
      try {
        const maximized = await apiToggleMaximizeMain();
        set({ maximized });
      } catch (error) {
        set({ error: error instanceof Error ? error.message : String(error) });
      }
    },

    minimize: async () => {
      try {
        await apiMinimizeMain();
      } catch (error) {
        set({ error: error instanceof Error ? error.message : String(error) });
      }
    },

    setCalendarFocusStyle: (style) => {
      writeSavedFocusStyle(style);
      set((state) => ({
        calendarFocusStyle: style,
        lastActiveFocusStyle: style === "off" ? state.lastActiveFocusStyle : style,
      }));
    },

    setCalendarFocusSize: (size) => {
      const clamped = clampFocusSize(size);
      writeSavedFocusSize(clamped);
      set({ calendarFocusSize: clamped });
    },

    setCalendarFocusZoomLinked: (linked) => {
      writeSavedFocusZoomLinked(linked);
      set({ calendarFocusZoomLinked: linked });
    },

    setCalendarFocusZoom: (zoom) => {
      const clamped = clampFocusZoom(zoom);
      writeSavedFocusZoom(clamped);
      set({ calendarFocusZoom: clamped });
    },

    setCalendarFocusEdgeMode: (edgeMode) => {
      writeSavedFocusEdgeMode(edgeMode);
      set({ calendarFocusEdgeMode: edgeMode });
    },

    setCalendarHoverScale: (scale) => {
      const clamped = clampHoverScale(scale);
      writeSavedHoverScale(clamped);
      set({ calendarHoverScale: clamped });
    },

    setCalendarHoverBackdrop: (backdrop) => {
      writeSavedHoverBackdrop(backdrop);
      set({ calendarHoverBackdrop: backdrop });
    },

    setCalendarHoverCardEnabled: (enabled) => {
      writeSavedHoverCardEnabled(enabled);
      set({ calendarHoverCardEnabled: enabled });
    },

    setActiveGalleryBackdropUrl: (url) => {
      if (url !== ownedGalleryBlobUrl) {
        revokeOwnedGalleryBlobUrl();
      }
      set({ activeGalleryBackdropUrl: url });
    },

    setActiveGalleryBackdropBlob: (blob) => {
      revokeOwnedGalleryBlobUrl();
      if (!blob || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
        set({ activeGalleryBackdropUrl: null });
        return;
      }
      const url = URL.createObjectURL(blob);
      ownedGalleryBlobUrl = url;
      set({ activeGalleryBackdropUrl: url });
    },

    setRemoteGalleryCache: (key, items, activeIndex = 0) => {
      const clampedIdx = items.length > 0 ? Math.max(0, Math.min(items.length - 1, activeIndex)) : 0;
      const cache: RemoteGalleryCache = { key, items, activeIndex: clampedIdx };
      writeSavedRemoteGalleryCache(cache);
      set({ remoteGalleryCache: cache });
    },

    setRemoteGalleryActiveIndex: (activeIndex) => {
      set((state) => {
        if (!state.remoteGalleryCache || state.remoteGalleryCache.items.length === 0) return state;
        const clamped = Math.max(
          0,
          Math.min(state.remoteGalleryCache.items.length - 1, Math.floor(activeIndex)),
        );
        if (state.remoteGalleryCache.activeIndex === clamped) return state;
        const next: RemoteGalleryCache = { ...state.remoteGalleryCache, activeIndex: clamped };
        writeSavedRemoteGalleryCache(next);
        return { remoteGalleryCache: next };
      });
    },

    updateGalleryConfig: (patch) => {
      set((state) => {
        const next: GalleryFeedConfig = {
          ...state.galleryConfig,
          ...patch,
        };
        writeSavedGalleryConfig(next);
        return { galleryConfig: next };
      });
    },

    toggleCalendarFocus: () => {
      const { calendarFocusStyle, lastActiveFocusStyle } = get();
      const next: CalendarFocusStyle = calendarFocusStyle === "off" ? lastActiveFocusStyle : "off";
      writeSavedFocusStyle(next);
      set({ calendarFocusStyle: next });
    },

    toggleCalendarHoverCard: () => {
      const next = !get().calendarHoverCardEnabled;
      writeSavedHoverCardEnabled(next);
      set({ calendarHoverCardEnabled: next });
    },

    clearError: () => set({ error: null }),
  }));
}

export const useModeStore = createModeStore();
