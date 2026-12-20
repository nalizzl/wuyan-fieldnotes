"use client";
import {memo} from "react";
import {AURORA_PRESETS, type AuroraPresetId, type ThemeMode} from "./aurora-theme";

type StarDef = {cx: number; cy: number; r: number; op: number; tw?: "a" | "b" | "c" | "d" | "e" | "f" | "g" | "h"};

// Star field taken from aurora-themes/assets/aurora.svg
const STARS: StarDef[] = [
  {cx: 785, cy: 262, r: 0.9, op: 0.48, tw: "c"}, {cx: 810, cy: 37, r: 1.8, op: 0.54}, {cx: 657, cy: 133, r: 1.7, op: 0.56},
  {cx: 123, cy: 233, r: 1.0, op: 0.57}, {cx: 253, cy: 262, r: 1.3, op: 0.32, tw: "b"}, {cx: 1503, cy: 454, r: 0.9, op: 0.48},
  {cx: 1529, cy: 89, r: 1.2, op: 0.52}, {cx: 1075, cy: 131, r: 0.9, op: 0.69}, {cx: 713, cy: 109, r: 1.4, op: 0.36, tw: "d"},
  {cx: 1237, cy: 165, r: 1.2, op: 0.33}, {cx: 1482, cy: 112, r: 1.8, op: 0.49}, {cx: 378, cy: 282, r: 1.2, op: 0.60},
  {cx: 1045, cy: 64, r: 1.0, op: 0.34, tw: "e"}, {cx: 76, cy: 193, r: 1.6, op: 0.56}, {cx: 1528, cy: 152, r: 1.3, op: 0.50},
  {cx: 702, cy: 392, r: 1.3, op: 0.48}, {cx: 422, cy: 111, r: 1.7, op: 0.41, tw: "a"}, {cx: 1227, cy: 402, r: 2.0, op: 0.67},
  {cx: 1377, cy: 350, r: 1.5, op: 0.52}, {cx: 39, cy: 151, r: 1.2, op: 0.39}, {cx: 630, cy: 321, r: 1.7, op: 0.68, tw: "c"},
  {cx: 11, cy: 168, r: 1.5, op: 0.48}, {cx: 143, cy: 464, r: 1.3, op: 0.65}, {cx: 940, cy: 220, r: 0.9, op: 0.62},
  {cx: 1434, cy: 124, r: 0.7, op: 0.58, tw: "b"}, {cx: 1116, cy: 309, r: 1.8, op: 0.39}, {cx: 1329, cy: 79, r: 0.7, op: 0.33},
  {cx: 34, cy: 251, r: 1.8, op: 0.64}, {cx: 233, cy: 231, r: 0.8, op: 0.50, tw: "c"}, {cx: 103, cy: 166, r: 1.0, op: 0.42},
  {cx: 1265, cy: 64, r: 0.9, op: 0.30}, {cx: 998, cy: 40, r: 1.2, op: 0.34}, {cx: 765, cy: 194, r: 0.7, op: 0.48, tw: "g"},
  {cx: 1182, cy: 158, r: 1.9, op: 0.59}, {cx: 1023, cy: 125, r: 1.2, op: 0.33}, {cx: 1410, cy: 39, r: 0.8, op: 0.37},
  {cx: 486, cy: 14, r: 1.5, op: 0.45, tw: "e"}, {cx: 864, cy: 424, r: 1.4, op: 0.47}, {cx: 192, cy: 421, r: 1.6, op: 0.50},
  {cx: 1450, cy: 317, r: 1.3, op: 0.69}, {cx: 1418, cy: 195, r: 1.3, op: 0.61, tw: "f"}, {cx: 1464, cy: 255, r: 2.0, op: 0.55},
  {cx: 1327, cy: 206, r: 0.8, op: 0.69}, {cx: 888, cy: 305, r: 1.2, op: 0.60}, {cx: 1252, cy: 235, r: 1.3, op: 0.59, tw: "h"},
  {cx: 83, cy: 173, r: 1.3, op: 0.70}, {cx: 1054, cy: 72, r: 1.6, op: 0.37}, {cx: 320, cy: 247, r: 1.1, op: 0.31},
  {cx: 1535, cy: 241, r: 0.7, op: 0.37, tw: "d"}, {cx: 1052, cy: 109, r: 1.7, op: 0.42}, {cx: 1452, cy: 280, r: 1.2, op: 0.63},
  {cx: 285, cy: 161, r: 1.2, op: 0.66}, {cx: 909, cy: 40, r: 0.9, op: 0.40, tw: "e"}, {cx: 643, cy: 239, r: 1.1, op: 0.31},
  {cx: 97, cy: 347, r: 1.3, op: 0.52}, {cx: 1440, cy: 49, r: 1.2, op: 0.39}, {cx: 624, cy: 15, r: 0.9, op: 0.64, tw: "g"},
  {cx: 46, cy: 251, r: 1.1, op: 0.44}, {cx: 371, cy: 343, r: 1.3, op: 0.39}, {cx: 1005, cy: 415, r: 1.9, op: 0.45},
  {cx: 1514, cy: 376, r: 1.2, op: 0.38, tw: "a"}, {cx: 214, cy: 339, r: 1.5, op: 0.69}, {cx: 442, cy: 165, r: 1.1, op: 0.36},
  {cx: 1472, cy: 290, r: 1.7, op: 0.58}, {cx: 442, cy: 274, r: 0.9, op: 0.68, tw: "f"}, {cx: 975, cy: 156, r: 1.1, op: 0.52},
  {cx: 907, cy: 58, r: 1.2, op: 0.63}, {cx: 1189, cy: 247, r: 1.4, op: 0.54}, {cx: 615, cy: 41, r: 0.9, op: 0.67, tw: "d"},
  {cx: 1206, cy: 433, r: 1.3, op: 0.65},
];

// 4-point diamond Christmas stars in the upper sky
const NOEL_STARS: {x: number; y: number; s: number; color: string; tw: string}[] = [
  {x: 1436, y: 128, s: 13, color: "#ffe59e", tw: "tw-b"},
  {x: 84, y: 136, s: 10, color: "#ffe59e", tw: "tw-e"},
  {x: 842, y: 92, s: 8.5, color: "#a8f2cf", tw: "tw-c"},
  {x: 1538, y: 244, s: 9, color: "#ffc2c8", tw: "tw-g"},
  {x: 64, y: 318, s: 8, color: "#ffe59e", tw: "tw-a"},
];

// Left & right margin pine forest trees so they frame the 1280px reading container visibly
const PINE_TREES: {x: number; h: number; w: number; starred?: boolean}[] = [
  {x: 28, h: 176, w: 62},
  {x: 78, h: 232, w: 78, starred: true},
  {x: 132, h: 148, w: 54},
  {x: 178, h: 118, w: 44},
  {x: 1362, h: 116, w: 44},
  {x: 1492, h: 164, w: 58},
  {x: 1546, h: 224, w: 76, starred: true},
  {x: 1588, h: 152, w: 54},
];

function pinePath(cx: number, baseY: number, h: number, w: number): string {
  const top = baseY - h;
  const t1 = baseY - h * 0.62;
  const t2 = baseY - h * 0.30;
  const w1 = w * 0.32;
  const w2 = w * 0.45;
  const w3 = w * 0.58;
  return [
    `M${cx},${top}`,
    `L${cx + w1},${t1} L${cx + w1 * 0.58},${t1}`,
    `L${cx + w2},${t2} L${cx + w2 * 0.64},${t2}`,
    `L${cx + w3},${baseY} L${cx - w3},${baseY}`,
    `L${cx - w2 * 0.64},${t2} L${cx - w2},${t2}`,
    `L${cx - w1 * 0.58},${t1} L${cx - w1},${t1} Z`,
  ].join(" ");
}

function pineSnowCapPath(cx: number, baseY: number, h: number, w: number): string {
  const top = baseY - h;
  const c1 = baseY - h * 0.77;
  const w1 = w * 0.19;
  return `M${cx},${top} L${cx + w1},${c1} Q${cx},${c1 + 6} ${cx - w1},${c1} Z`;
}

const RIBBONS = [
  {d: "M-120 380 C280 140 600 500 900 260 S1520 100 1720 300", w: 140},
  {d: "M-120 510 C240 350 640 630 1000 410 S1540 290 1720 450", w: 96},
  {d: "M-120 240 C320 300 680 120 1040 200 S1520 240 1720 160", w: 60},
] as const;

function AuroraSkyInner({preset = "noel", mode = "dark", motion = true}: {preset?: AuroraPresetId; mode?: ThemeMode; motion?: boolean}) {
  const v = AURORA_PRESETS[preset][mode];
  const isDark = mode === "dark";
  const isNoel = preset === "noel";
  const stops: string[][] = [[...v.g1], [...v.g2], [...v.g3]];

  return (
    <div className={"ambientBg" + (motion ? "" : " isStatic")} aria-hidden="true">
      <svg className="auroraLayer" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
        <defs>
          <radialGradient id="aurora-hz" cx="0.5" cy="1" r="0.8">
            <stop offset="0" stopColor={v.horizonColor} stopOpacity={v.horizonOpacity}/>
            <stop offset="1" stopColor={v.horizonColor} stopOpacity="0"/>
          </radialGradient>
        </defs>
        <rect x="0" y="315" width="1600" height="585" fill="url(#aurora-hz)"/>
      </svg>

      {isDark && (
        <svg className="auroraLayer auroraStars" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
          <g fill={v.starColor}>
            {STARS.map((s, i) => (
              <circle key={i} className={s.tw ? "auroraTw tw-" + s.tw : undefined} cx={s.cx} cy={s.cy} r={s.r} opacity={s.op}/>
            ))}
          </g>
          {isNoel && (
            <g>
              {NOEL_STARS.map((ns, i) => (
                <g key={i} transform={`translate(${ns.x},${ns.y})`} className={"auroraTw " + ns.tw}>
                  <circle r={ns.s * 1.1} fill={ns.color} opacity="0.20"/>
                  <path
                    d={`M0,${-ns.s} Q0,0 ${ns.s},0 Q0,0 0,${ns.s} Q0,0 ${-ns.s},0 Q0,0 0,${-ns.s} Z`}
                    fill={ns.color}
                    opacity="0.92"
                  />
                </g>
              ))}
            </g>
          )}
        </svg>
      )}

      {RIBBONS.map((rb, i) => (
        <svg key={i} className={"auroraLayer auroraRibbon auroraR" + (i + 1)} viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
          <defs>
            <filter id={"aurora-blur-" + i} x="-20%" y="-60%" width="140%" height="220%">
              <feGaussianBlur stdDeviation="52"/>
            </filter>
            <linearGradient id={"aurora-g" + i} x1="0" x2="1">
              {stops[i].map((c, j) => (
                <stop key={j} offset={stops[i].length === 1 ? 0 : j / (stops[i].length - 1)} stopColor={c}/>
              ))}
            </linearGradient>
          </defs>
          <path
            d={rb.d}
            fill="none"
            strokeLinecap="round"
            stroke={"url(#aurora-g" + i + ")"}
            strokeWidth={rb.w}
            opacity={v.ribbonOpacity[i]}
            filter={"url(#aurora-blur-" + i + ")"}
          />
        </svg>
      ))}

      {isDark && (
        <svg className="auroraLayer" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="aurora-meteor" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor={v.meteorColor} stopOpacity="0.68"/>
              <stop offset="1" stopColor={v.meteorColor} stopOpacity="0"/>
            </linearGradient>
          </defs>
          <g className="auroraMeteor">
            <g transform="translate(1220,90) rotate(-28)">
              <rect x="0" y="-0.6" width="96" height="1.2" rx="0.6" fill="url(#aurora-meteor)"/>
            </g>
          </g>
        </svg>
      )}

      <div className="auroraReadingVeil"/>

      {isNoel && (
        <svg className="auroraLayer noelHorizonSvg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice">
          <defs>
            <radialGradient id="noel-moon-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#fff3cc" stopOpacity={isDark ? "0.85" : "0.65"}/>
              <stop offset="45%" stopColor="#ffe29a" stopOpacity={isDark ? "0.26" : "0.18"}/>
              <stop offset="100%" stopColor="#ffe29a" stopOpacity="0"/>
            </radialGradient>
          </defs>

          {/* Upper-left glowing winter moon + gliding Santa sleigh & reindeer silhouette */}
          <g transform="translate(154, 152)">
            <circle cx="0" cy="0" r="64" fill="url(#noel-moon-glow)"/>
            <circle cx="0" cy="0" r="24" fill={isDark ? "#fff7df" : "#fff9ea"} opacity={isDark ? "0.78" : "0.65"}/>
            <g className="noelSleighGlide" fill={isDark ? "#13211b" : "#8b4c3e"} opacity={isDark ? "0.82" : "0.42"}>
              {/* Sleigh body & runner */}
              <path d="M-26,4 C-22,4 -19,0 -15,0 L-5,0 C-3,0 -2,2 -1,5 L-24,5 Z"/>
              <path d="M-28,7 L-1,7 C2,7 4,5 4,3" fill="none" stroke={isDark ? "#13211b" : "#8b4c3e"} strokeWidth="1.2"/>
              {/* Santa silhouette */}
              <circle cx="-12" cy="-3.2" r="2.6"/>
              <path d="M-16,0 C-16,-3 -9,-3 -8,0 Z"/>
              {/* Reins */}
              <line x1="-2" y1="2" x2="24" y2="0" stroke={isDark ? "#13211b" : "#8b4c3e"} strokeWidth="0.7" opacity="0.7"/>
              {/* Reindeer 1 */}
              <ellipse cx="12" cy="1.5" rx="4.2" ry="2"/>
              <path d="M15,0 L17,-4 L19,-3 M17,-4 L16,-7 M17,-4 L19,-6.5 M9,3 L7,7 M14,3 L16,7" stroke={isDark ? "#13211b" : "#8b4c3e"} strokeWidth="1.1" strokeLinecap="round"/>
              {/* Reindeer 2 (lead) */}
              <ellipse cx="26" cy="-0.5" rx="4" ry="1.9"/>
              <path d="M29,-2 L31,-6 L33,-5 M31,-6 L30,-9 M31,-6 L33,-8.5 M23,1 L21,5 M28,1 L30,5" stroke={isDark ? "#13211b" : "#8b4c3e"} strokeWidth="1.1" strokeLinecap="round"/>
              {/* Rudolph tiny glowing red nose */}
              <circle cx="33.6" cy="-4.8" r="1.1" fill="#ff5464"/>
            </g>
          </g>

          {/* Rolling snow hills on left & right horizon */}
          <path
            d="M0,900 L0,836 Q150,810 340,858 Q640,892 980,884 Q1310,872 1600,828 L1600,900 Z"
            fill={isDark ? "#172b22" : "#d8e6de"}
            opacity={isDark ? "0.86" : "0.72"}
          />
          <path
            d="M0,836 Q150,810 340,858 M1260,868 Q1440,842 1600,828"
            fill="none"
            stroke={isDark ? "#9ad4b8" : "#ffffff"}
            strokeOpacity={isDark ? "0.22" : "0.75"}
            strokeWidth="1.5"
          />

          {/* Cozy Nordic A-Frame Snow Cabin with warm candlelit windows */}
          <g transform="translate(1426, 846)">
            {/* Chimney & smoke */}
            <rect x="11" y="-34" width="6" height="14" fill={isDark ? "#293832" : "#9aa8a0"}/>
            <path d="M14,-37 Q10,-46 16,-53 T14,-68" fill="none" stroke={isDark ? "#dcebe3" : "#9fb2a8"} strokeOpacity="0.28" strokeWidth="2" strokeLinecap="round"/>
            {/* Cabin walls */}
            <polygon points="-24,0 0,-32 24,0" fill={isDark ? "#23362d" : "#b8cbc0"}/>
            {/* Snowy pitched roof */}
            <polyline points="-28,2 0,-35 28,2" fill="none" stroke={isDark ? "#d8ece2" : "#ffffff"} strokeOpacity={isDark ? "0.58" : "0.92"} strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"/>
            {/* Warm glowing amber windows */}
            <rect x="-9" y="-15" width="7" height="8" rx="1.2" fill="#ffd46b"/>
            <rect x="2" y="-15" width="7" height="8" rx="1.2" fill="#ffd46b"/>
            <circle cx="0" cy="-11" r="18" fill="#ffb84d" opacity={isDark ? "0.22" : "0.14"}/>
          </g>

          {/* Snow-capped pine forest trees along left & right edges */}
          <g>
            {PINE_TREES.map((t, i) => (
              <g key={i}>
                <path
                  d={pinePath(t.x, 868, t.h, t.w)}
                  fill={isDark ? "#1a3328" : "#b7cfc1"}
                  stroke={isDark ? "#529e78" : "#ffffff"}
                  strokeOpacity={isDark ? "0.22" : "0.55"}
                  strokeWidth="1"
                />
                <path
                  d={pineSnowCapPath(t.x, 868, t.h, t.w)}
                  fill={isDark ? "#d8eee3" : "#ffffff"}
                  opacity={isDark ? "0.34" : "0.82"}
                />
                {t.starred && (
                  <g transform={`translate(${t.x}, ${868 - t.h - 4})`} className="auroraTw tw-b">
                    <circle r="8" fill="#ffe28a" opacity="0.26"/>
                    <path d="M0,-6 Q0,0 6,0 Q0,0 0,6 Q0,0 -6,0 Q0,0 0,-6 Z" fill="#ffe596"/>
                  </g>
                )}
              </g>
            ))}
          </g>

          {/* Twinkling Christmas tree fairy lights on the tall left & right pines */}
          <g>
            <circle cx="68" cy="702" r="2.5" fill="#ffd97d" className="auroraTw tw-a"/>
            <circle cx="88" cy="738" r="2.5" fill="#ff6b7a" className="auroraTw tw-d"/>
            <circle cx="64" cy="776" r="2.4" fill="#6ee6a8" className="auroraTw tw-f"/>
            <circle cx="94" cy="806" r="2.6" fill="#ffd97d" className="auroraTw tw-c"/>
            <circle cx="34" cy="756" r="2.2" fill="#98d8ff" className="auroraTw tw-g"/>

            <circle cx="1536" cy="712" r="2.5" fill="#ffd97d" className="auroraTw tw-e"/>
            <circle cx="1556" cy="748" r="2.5" fill="#ff6b7a" className="auroraTw tw-b"/>
            <circle cx="1534" cy="786" r="2.4" fill="#6ee6a8" className="auroraTw tw-h"/>
            <circle cx="1560" cy="814" r="2.6" fill="#ffd97d" className="auroraTw tw-a"/>
            <circle cx="1496" cy="762" r="2.2" fill="#ff6b7a" className="auroraTw tw-d"/>
          </g>
        </svg>
      )}
    </div>
  );
}

export default memo(AuroraSkyInner);
