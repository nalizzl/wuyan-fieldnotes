export type AuroraPresetId = "noel" | "aurora" | "dusk" | "sunset" | "rose";
export type ThemeMode = "dark" | "light";

export type AuroraThemeState = {
  preset: AuroraPresetId;
  mode: ThemeMode;
  auroraMotion: boolean;
};

export type AuroraPaletteVisual = {
  themeColor: string;
  swatchPrimary: string;
  swatchAurora: string;
  g1: [string, string, string];
  g2: [string, string];
  g3: [string, string];
  horizonColor: string;
  horizonOpacity: number;
  starColor: string;
  meteorColor: string;
  ribbonOpacity: [number, number, number];
  snowWarmRgb: string;
  snowAuroraRgb: string;
  snowAccentRgb?: string;
  snowShadow: string;
};

export type AuroraPresetMeta = {
  id: AuroraPresetId;
  name: string;
  en: string;
  desc: string;
  seasonal?: string;
  dark: AuroraPaletteVisual;
  light: AuroraPaletteVisual;
};

export const THEME_STORAGE_KEY = "wuyan_aurora_theme_v2";

export const AURORA_PRESETS: Record<AuroraPresetId, AuroraPresetMeta> = {
  noel: {
    id: "noel",
    name: "圣诞",
    en: "Aurora Noel",
    desc: "冷杉松夜 · 翠绿绯红极光与暖金星雪",
    seasonal: "WINTER NOEL · 圣诞限定",
    dark: {
      themeColor: "#101714",
      swatchPrimary: "#e85d68",
      swatchAurora: "#5ad89c",
      g1: ["#52d696", "#ffd678", "#ff6b7a"],
      g2: ["#ff7582", "#f5c874"],
      g3: ["#5ce0a8", "#8fd3ff"],
      horizonColor: "#e88458",
      horizonOpacity: 0.30,
      starColor: "#fff6e8",
      meteorColor: "#ffe4a8",
      ribbonOpacity: [0.56, 0.44, 0.32],
      snowWarmRgb: "255, 216, 134",
      snowAuroraRgb: "126, 232, 180",
      snowAccentRgb: "255, 134, 144",
      snowShadow: "rgba(4, 12, 8, 0.46)",
    },
    light: {
      themeColor: "#f4f2ec",
      swatchPrimary: "#b2323a",
      swatchAurora: "#268a5e",
      g1: ["#2eb87a", "#f2b84b", "#e85262"],
      g2: ["#e8606c", "#f4ba58"],
      g3: ["#38c288", "#68b8e8"],
      horizonColor: "#e89a54",
      horizonOpacity: 0.26,
      starColor: "#1d2420",
      meteorColor: "#b2323a",
      ribbonOpacity: [0.40, 0.32, 0.24],
      snowWarmRgb: "224, 164, 68",
      snowAuroraRgb: "52, 168, 114",
      snowAccentRgb: "216, 82, 92",
      snowShadow: "rgba(26, 42, 34, 0.22)",
    },
  },
  aurora: {
    id: "aurora",
    name: "极光",
    en: "Aurora",
    desc: "暖炭夜空 · 青紫极光与琥珀微光",
    dark: {
      themeColor: "#151413",
      swatchPrimary: "#f0b072",
      swatchAurora: "#7ee0d2",
      g1: ["#7ee0d2", "#6bdba7", "#9d86ff"],
      g2: ["#9d86ff", "#8fd3ff"],
      g3: ["#6bdba7", "#8fd3ff"],
      horizonColor: "#e8a060",
      horizonOpacity: 0.32,
      starColor: "#f4f1ec",
      meteorColor: "#ccefeb",
      ribbonOpacity: [0.56, 0.44, 0.32],
      snowWarmRgb: "245, 212, 174",
      snowAuroraRgb: "168, 238, 228",
      snowShadow: "rgba(0, 0, 0, 0.42)",
    },
    light: {
      themeColor: "#f1f0ee",
      swatchPrimary: "#a65a17",
      swatchAurora: "#3cc8b4",
      g1: ["#3cc8b4", "#4fc98a", "#8b6cff"],
      g2: ["#8b6cff", "#5ab8f0"],
      g3: ["#4fc98a", "#5ab8f0"],
      horizonColor: "#f0b072",
      horizonOpacity: 0.30,
      starColor: "#1f1d1b",
      meteorColor: "#3cc8b4",
      ribbonOpacity: [0.42, 0.33, 0.24],
      snowWarmRgb: "228, 162, 98",
      snowAuroraRgb: "72, 186, 170",
      snowShadow: "rgba(42, 36, 30, 0.22)",
    },
  },
  dusk: {
    id: "dusk",
    name: "暮光",
    en: "Aurora Dusk",
    desc: "深紫暮夜 · 绯粉紫霞与珊瑚暖杏",
    dark: {
      themeColor: "#17121a",
      swatchPrimary: "#ffa877",
      swatchAurora: "#b08cff",
      g1: ["#ffb86b", "#ff7a90", "#b08cff"],
      g2: ["#ff9a7a", "#ffcf8a"],
      g3: ["#c9a0ff", "#ff9eb5"],
      horizonColor: "#ff8a6b",
      horizonOpacity: 0.32,
      starColor: "#fff1e6",
      meteorColor: "#edd6c8",
      ribbonOpacity: [0.56, 0.44, 0.32],
      snowWarmRgb: "255, 206, 176",
      snowAuroraRgb: "212, 184, 255",
      snowShadow: "rgba(10, 6, 14, 0.44)",
    },
    light: {
      themeColor: "#f2eff1",
      swatchPrimary: "#b35a2e",
      swatchAurora: "#9a70ff",
      g1: ["#ff9a4a", "#ff5c80", "#9a70ff"],
      g2: ["#ff7f5c", "#ffb060"],
      g3: ["#a880ff", "#ff7fa0"],
      horizonColor: "#ff8a6b",
      horizonOpacity: 0.28,
      starColor: "#241c22",
      meteorColor: "#b35a2e",
      ribbonOpacity: [0.40, 0.32, 0.24],
      snowWarmRgb: "228, 142, 106",
      snowAuroraRgb: "162, 128, 240",
      snowShadow: "rgba(48, 30, 44, 0.22)",
    },
  },
  sunset: {
    id: "sunset",
    name: "晚霞",
    en: "Aurora Sunset",
    desc: "焦糖夜色 · 金橙绯霞与落日余晖",
    dark: {
      themeColor: "#171514",
      swatchPrimary: "#ff9a62",
      swatchAurora: "#ffd27a",
      g1: ["#ff8a5c", "#ffd27a", "#ff6fa1"],
      g2: ["#ffb36b", "#ff7f6b"],
      g3: ["#ffd9a0", "#ff9a8a"],
      horizonColor: "#ff7a4a",
      horizonOpacity: 0.32,
      starColor: "#fff4e8",
      meteorColor: "#f0dcc0",
      ribbonOpacity: [0.55, 0.43, 0.32],
      snowWarmRgb: "255, 214, 168",
      snowAuroraRgb: "255, 174, 152",
      snowShadow: "rgba(12, 8, 6, 0.44)",
    },
    light: {
      themeColor: "#f2f1ef",
      swatchPrimary: "#b8501f",
      swatchAurora: "#ff9a4a",
      g1: ["#ff7a3c", "#ffc24a", "#ff4f8a"],
      g2: ["#ff9a4a", "#ff6a50"],
      g3: ["#ffc070", "#ff8070"],
      horizonColor: "#ff7a4a",
      horizonOpacity: 0.28,
      starColor: "#221e1b",
      meteorColor: "#b8501f",
      ribbonOpacity: [0.40, 0.32, 0.24],
      snowWarmRgb: "230, 146, 92",
      snowAuroraRgb: "236, 122, 146",
      snowShadow: "rgba(46, 34, 26, 0.22)",
    },
  },
  rose: {
    id: "rose",
    name: "玫瑰",
    en: "Aurora Rose",
    desc: "紫檀夜幕 · 柔粉星紫与玫瑰粉金",
    dark: {
      themeColor: "#15111a",
      swatchPrimary: "#f4a3c4",
      swatchAurora: "#c9a0ff",
      g1: ["#ff8fb8", "#c9a0ff", "#ffc49b"],
      g2: ["#ffb0c8", "#ffd0a8"],
      g3: ["#d8b4ff", "#ff9ec0"],
      horizonColor: "#ff8fb8",
      horizonOpacity: 0.30,
      starColor: "#fff0f5",
      meteorColor: "#ecd4e2",
      ribbonOpacity: [0.55, 0.43, 0.32],
      snowWarmRgb: "252, 198, 222",
      snowAuroraRgb: "212, 184, 255",
      snowShadow: "rgba(12, 6, 16, 0.44)",
    },
    light: {
      themeColor: "#f4f0f2",
      swatchPrimary: "#b0446f",
      swatchAurora: "#b080ff",
      g1: ["#ff6fa0", "#b080ff", "#ffa070"],
      g2: ["#ff90b0", "#ffb080"],
      g3: ["#c090ff", "#ff80a8"],
      horizonColor: "#ff8fb8",
      horizonOpacity: 0.28,
      starColor: "#251c22",
      meteorColor: "#b0446f",
      ribbonOpacity: [0.40, 0.32, 0.24],
      snowWarmRgb: "222, 128, 168",
      snowAuroraRgb: "168, 132, 236",
      snowShadow: "rgba(46, 28, 42, 0.22)",
    },
  },
};

export const AURORA_PRESET_LIST: AuroraPresetMeta[] = [
  AURORA_PRESETS.noel,
  AURORA_PRESETS.aurora,
  AURORA_PRESETS.dusk,
  AURORA_PRESETS.sunset,
  AURORA_PRESETS.rose,
];

export const DEFAULT_AURORA_THEME: AuroraThemeState = {
  preset: "noel",
  mode: "dark",
  auroraMotion: true,
};

export function isAuroraPresetId(v: unknown): v is AuroraPresetId {
  return v === "noel" || v === "aurora" || v === "dusk" || v === "sunset" || v === "rose";
}

export function readAuroraTheme(): AuroraThemeState {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) return DEFAULT_AURORA_THEME;
    const parsed = JSON.parse(raw) as Partial<AuroraThemeState>;
    return {
      preset: isAuroraPresetId(parsed.preset) ? parsed.preset : "noel",
      mode: parsed.mode === "light" ? "light" : "dark",
      auroraMotion: parsed.auroraMotion !== false,
    };
  } catch {
    return DEFAULT_AURORA_THEME;
  }
}

export function applyAuroraThemeToDom(state: AuroraThemeState) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.theme = state.preset;
  root.dataset.mode = state.mode;
  root.dataset.auroraMotion = state.auroraMotion ? "on" : "off";
  const visual = AURORA_PRESETS[state.preset][state.mode];
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute("content", visual.themeColor);
  }
}

export function writeAuroraTheme(state: AuroraThemeState) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(state));
  } catch {}
  applyAuroraThemeToDom(state);
}
