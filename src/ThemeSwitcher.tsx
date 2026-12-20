"use client";
import {useCallback, useEffect, useRef, useState} from "react";
import {Moon, Sun, Sparkles, Snowflake, Check, TreePine} from "lucide-react";
import {
  AURORA_PRESET_LIST,
  AURORA_PRESETS,
  applyAuroraThemeToDom,
  readAuroraTheme,
  writeAuroraTheme,
  type AuroraPresetId,
  type AuroraThemeState,
  type ThemeMode,
  THEME_STORAGE_KEY,
} from "./aurora-theme";

const SNOW_STORAGE_KEY = "wuyan_snow_v1";

export function useAuroraEnvironment() {
  const [theme, setTheme] = useState<AuroraThemeState>(() => readAuroraTheme());
  const [snowOn, setSnowOn] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SNOW_STORAGE_KEY) !== "off";
    } catch {
      return true;
    }
  });

  useEffect(() => {
    applyAuroraThemeToDom(theme);
  }, [theme]);

  useEffect(() => {
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === THEME_STORAGE_KEY) {
        const next = readAuroraTheme();
        setTheme(next);
        applyAuroraThemeToDom(next);
      } else if (ev.key === SNOW_STORAGE_KEY) {
        setSnowOn(ev.newValue !== "off");
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const setPreset = useCallback((preset: AuroraPresetId) => {
    setTheme((curr) => {
      const next = {...curr, preset};
      writeAuroraTheme(next);
      return next;
    });
  }, []);

  const setMode = useCallback((mode: ThemeMode) => {
    setTheme((curr) => {
      const next = {...curr, mode};
      writeAuroraTheme(next);
      return next;
    });
  }, []);

  const toggleMode = useCallback(() => {
    setTheme((curr) => {
      const next: AuroraThemeState = {...curr, mode: curr.mode === "dark" ? "light" : "dark"};
      writeAuroraTheme(next);
      return next;
    });
  }, []);

  const toggleAuroraMotion = useCallback(() => {
    setTheme((curr) => {
      const next = {...curr, auroraMotion: !curr.auroraMotion};
      writeAuroraTheme(next);
      return next;
    });
  }, []);

  const toggleSnow = useCallback(() => {
    setSnowOn((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SNOW_STORAGE_KEY, next ? "on" : "off");
      } catch {}
      return next;
    });
  }, []);

  return {
    theme,
    snowOn,
    setPreset,
    setMode,
    toggleMode,
    toggleAuroraMotion,
    toggleSnow,
  };
}

export function ThemeSwitcher({
  theme,
  snowOn,
  onSelectPreset,
  onSelectMode,
  onToggleAuroraMotion,
  onToggleSnow,
  compact = false,
}: {
  theme: AuroraThemeState;
  snowOn: boolean;
  onSelectPreset: (preset: AuroraPresetId) => void;
  onSelectMode: (mode: ThemeMode) => void;
  onToggleAuroraMotion: () => void;
  onToggleSnow: () => void;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const currentMeta = AURORA_PRESETS[theme.preset];
  const seasonalPreset = AURORA_PRESETS.noel;
  const classicPresets = AURORA_PRESET_LIST.filter((p) => p.id !== "noel");

  useEffect(() => {
    if (!open) return;
    const onDown = (e: globalThis.MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className={"themeControls" + (compact ? " isCompact" : "")} ref={wrapRef}>
      <button
        type="button"
        className={"themeTrigger" + (open ? " active" : "") + (theme.preset === "noel" ? " isNoel" : "")}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`极光外观设置（当前：${currentMeta.name} · ${theme.mode === "dark" ? "深色" : "浅色"}）`}
        title={`当前主题：${currentMeta.en} ${currentMeta.name}（${theme.mode === "dark" ? "深色" : "浅色"}）· 点击切换圣诞与四色极光`}
        onClick={() => setOpen((v) => !v)}
      >
        <span className={"themeSwatchDot swatch-" + theme.preset} aria-hidden="true"/>
        {theme.preset === "noel" && <TreePine size={13.5} className="noelPineGlyph"/>}
        <span className="themeTriggerText">{currentMeta.name}</span>
        {theme.mode === "dark" ? <Moon size={13.5}/> : <Sun size={13.5}/>}
      </button>

      <button
        type="button"
        className={"snowToggle" + (snowOn ? " active" : "")}
        aria-pressed={snowOn}
        aria-label={snowOn ? "暂停飘雪" : "开启飘雪"}
        title={snowOn ? "星夜飘雪已开启 · 点击关闭飘雪" : "当前已关闭飘雪 · 点击开启极光飘雪"}
        onClick={onToggleSnow}
      >
        <Snowflake size={15}/>
      </button>

      {open && (
        <div className="themePopover" role="dialog" aria-label="极光与圣诞主题设置">
          <div className="themePopHead">
            <div>
              <strong>Aurora 极光外观</strong>
              <small>{currentMeta.desc}</small>
            </div>
            <div className="themeModeSeg" role="radiogroup" aria-label="深浅模式">
              <button
                type="button"
                role="radio"
                aria-checked={theme.mode === "dark"}
                className={theme.mode === "dark" ? "active" : ""}
                onClick={() => onSelectMode("dark")}
              >
                <Moon size={13}/>深色
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={theme.mode === "light"}
                className={theme.mode === "light" ? "active" : ""}
                onClick={() => onSelectMode("light")}
              >
                <Sun size={13}/>浅色
              </button>
            </div>
          </div>

          <div className="themePresetStack" role="radiogroup" aria-label="主题预设">
            <button
              type="button"
              role="radio"
              aria-checked={theme.preset === "noel"}
              className={"themePresetCard isFeaturedNoel" + (theme.preset === "noel" ? " active" : "")}
              onClick={() => onSelectPreset("noel")}
            >
              <span className="presetOrb swatch-noel" aria-hidden="true"/>
              <span className="presetNames">
                <span className="presetTitleRow">
                  <strong>{seasonalPreset.name} · Noel</strong>
                  <em className="noelSeasonTag"><TreePine size={11}/>圣诞季</em>
                </span>
                <small>松夜翠光 · 冬青绯红与暖金星雪</small>
              </span>
              {theme.preset === "noel" && <Check size={14} className="presetCheck"/>}
            </button>

            <div className="themePresetGrid">
              {classicPresets.map((p) => {
                const active = p.id === theme.preset;
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={"themePresetCard" + (active ? " active" : "")}
                    onClick={() => onSelectPreset(p.id)}
                  >
                    <span className={"presetOrb swatch-" + p.id} aria-hidden="true"/>
                    <span className="presetNames">
                      <strong>{p.name}</strong>
                      <small>{p.en.replace("Aurora ", "") || "Aurora"}</small>
                    </span>
                    {active && <Check size={13.5} className="presetCheck"/>}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="themeFxRow">
            <button
              type="button"
              className={"themeFxBtn" + (theme.auroraMotion ? " active" : "")}
              aria-pressed={theme.auroraMotion}
              onClick={onToggleAuroraMotion}
            >
              <Sparkles size={13.5}/>
              <span>极光流光</span>
              <em>{theme.auroraMotion ? "流动" : "静止"}</em>
            </button>
            <button
              type="button"
              className={"themeFxBtn" + (snowOn ? " active" : "")}
              aria-pressed={snowOn}
              onClick={onToggleSnow}
            >
              <Snowflake size={13.5}/>
              <span>极光飘雪</span>
              <em>{snowOn ? "开启" : "关闭"}</em>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
