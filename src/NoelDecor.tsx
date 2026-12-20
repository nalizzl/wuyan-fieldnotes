"use client";
import {memo} from "react";

export function getNoelCountdownLabel(now = new Date()): string {
  const month = now.getMonth() + 1;
  const day = now.getDate();
  if (month === 12 && day === 24) return "平安夜快乐 · Christmas Eve";
  if (month === 12 && day === 25) return "圣诞快乐 · Merry Christmas";
  if (month === 12 && day < 24) {
    const diff = 25 - day;
    return `距圣诞节 ${diff} 天 · 暖冬愉快`;
  }
  if (month === 12 && day > 25) return "圣诞季 · 岁末暖冬愉快";
  return "圣诞特辑 · Merry Christmas";
}

/**
 * Playful vector Santa Hat perched on the top-right corner of .brandicon
 */
export const BrandSantaHat = memo(function BrandSantaHat() {
  return (
    <svg className="brandSantaHat" viewBox="0 0 36 30" aria-hidden="true">
      <defs>
        <linearGradient id="santa-red" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f04b58"/>
          <stop offset="60%" stopColor="#d22c3a"/>
          <stop offset="100%" stopColor="#a61d29"/>
        </linearGradient>
      </defs>
      {/* Red velvet cap */}
      <path
        d="M4,21 C6,10 15,3 25,5 C30,6 32,11 31,16 C28,12 23,11 19,14 L25,21 Z"
        fill="url(#santa-red)"
      />
      {/* Fluffy white fur brim */}
      <rect x="2" y="18.5" width="23" height="6.2" rx="3.1" fill="#fbf8f3" stroke="#e2dcd2" strokeWidth="0.7"/>
      {/* Hanging pom-pom */}
      <circle cx="31.2" cy="17.2" r="3.8" fill="#fbf8f3" stroke="#e2dcd2" strokeWidth="0.7"/>
    </svg>
  );
});

type Bulb = {x: number; y: number; c: "gold" | "red" | "green" | "ice"; tw: string};

const GARLAND_BULBS: Bulb[] = [
  {x: 55, y: 12, c: "gold", tw: "tw-a"},
  {x: 112, y: 19, c: "red", tw: "tw-d"},
  {x: 170, y: 21, c: "green", tw: "tw-b"},
  {x: 228, y: 16, c: "gold", tw: "tw-f"},
  {x: 285, y: 7, c: "ice", tw: "tw-c"},
  {x: 345, y: 14, c: "red", tw: "tw-g"},
  {x: 405, y: 21, c: "gold", tw: "tw-a"},
  {x: 465, y: 19, c: "green", tw: "tw-e"},
  {x: 525, y: 11, c: "red", tw: "tw-b"},
  {x: 580, y: 6, c: "gold", tw: "tw-h"},
  {x: 640, y: 15, c: "green", tw: "tw-d"},
  {x: 700, y: 21, c: "gold", tw: "tw-c"},
  {x: 760, y: 19, c: "red", tw: "tw-f"},
  {x: 818, y: 11, c: "ice", tw: "tw-a"},
  {x: 875, y: 6, c: "gold", tw: "tw-e"},
  {x: 935, y: 15, c: "red", tw: "tw-b"},
  {x: 995, y: 21, c: "green", tw: "tw-g"},
  {x: 1055, y: 19, c: "gold", tw: "tw-d"},
  {x: 1112, y: 11, c: "red", tw: "tw-h"},
  {x: 1168, y: 6, c: "green", tw: "tw-c"},
  {x: 1228, y: 15, c: "gold", tw: "tw-a"},
  {x: 1288, y: 21, c: "red", tw: "tw-e"},
  {x: 1348, y: 18, c: "ice", tw: "tw-b"},
  {x: 1405, y: 9, c: "gold", tw: "tw-f"},
];

const BULB_HEX: Record<Bulb["c"], {core: string; halo: string}> = {
  gold: {core: "#ffe494", halo: "#ffb940"},
  red: {core: "#ff7e8a", halo: "#f03e4e"},
  green: {core: "#7ef0b5", halo: "#2ec47a"},
  ice: {core: "#b4e4ff", halo: "#5cb4f0"},
};

const KNOT_XS = [285, 580, 875, 1168];

/**
 * Festive fairy-light string + pine & holly knots suspended right under <header>
 */
export const NoelHeaderGarland = memo(function NoelHeaderGarland() {
  return (
    <div className="noelGarlandBar" aria-hidden="true">
      <svg className="noelGarlandSvg" viewBox="0 0 1440 34" preserveAspectRatio="xMidYMin slice">
        {/* Soft pine needle tufts along the top edge */}
        <g stroke="#2a6e4d" strokeWidth="2.2" strokeLinecap="round" opacity="0.72">
          {KNOT_XS.map((kx) => (
            <g key={kx} transform={`translate(${kx}, 3)`}>
              <path d="M-18,0 L-6,7 M-12,0 L-3,9 M18,0 L6,7 M12,0 L3,9 M0,0 L0,10"/>
            </g>
          ))}
        </g>

        {/* Draped golden fairy-light cord */}
        <path
          d="M-10,3 Q140,37 285,5 Q432,37 580,5 Q728,37 875,5 Q1022,37 1168,5 Q1308,37 1450,4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          opacity="0.46"
        />

        {/* Holly berries at swag knots */}
        {KNOT_XS.map((kx) => (
          <g key={kx} transform={`translate(${kx}, 5)`}>
            <circle cx="-2.4" cy="1.2" r="2.2" fill="#e84552"/>
            <circle cx="2.4" cy="1.2" r="2.2" fill="#e84552"/>
            <circle cx="0" cy="-1.2" r="2.3" fill="#ff626f"/>
          </g>
        ))}

        {/* Twinkling warm fairy bulbs */}
        {GARLAND_BULBS.map((b, i) => {
          const col = BULB_HEX[b.c];
          return (
            <g key={i} transform={`translate(${b.x}, ${b.y})`} className={"noelBulb " + b.tw}>
              <rect x="-1.3" y="-3.2" width="2.6" height="2.4" rx="0.6" fill="#8b7d6b"/>
              <circle cx="0" cy="2.2" r="6.8" fill={col.halo} opacity="0.28"/>
              <ellipse cx="0" cy="2.2" rx="2.7" ry="3.6" fill={col.core}/>
            </g>
          );
        })}
      </svg>
    </div>
  );
});

/**
 * Hanging swaying glass Christmas ornaments + golden star inside .hero,
 * plus a holly-leaf & red-berry corner sprig for .heroVisual
 */
export const NoelHeroOrnaments = memo(function NoelHeroOrnaments() {
  return (
    <div className="noelHeroOrnaments" aria-hidden="true">
      {/* Left short golden star drop */}
      <svg className="noelBauble baubleA" viewBox="0 0 36 86">
        <line x1="18" y1="0" x2="18" y2="48" stroke="#e8c374" strokeWidth="1.1" strokeOpacity="0.65"/>
        <circle cx="18" cy="63" r="14" fill="#ffd97d" fillOpacity="0.16"/>
        <path
          d="M18,48 L21.4,58.6 L32,62 L21.4,65.4 L18,76 L14.6,65.4 L4,62 L14.6,58.6 Z"
          fill="#ffe28a"
          stroke="#fff6d6"
          strokeWidth="0.8"
        />
      </svg>

      {/* Right crimson glass bauble */}
      <svg className="noelBauble baubleB" viewBox="0 0 44 112">
        <defs>
          <radialGradient id="bauble-red" cx="35%" cy="32%" r="68%">
            <stop offset="0%" stopColor="#ff949e"/>
            <stop offset="48%" stopColor="#dc3848"/>
            <stop offset="100%" stopColor="#8c1824"/>
          </radialGradient>
        </defs>
        <line x1="22" y1="0" x2="22" y2="64" stroke="#e8c374" strokeWidth="1.1" strokeOpacity="0.68"/>
        <rect x="18" y="63" width="8" height="5" rx="1.4" fill="#e8c374"/>
        <circle cx="22" cy="84" r="16.5" fill="url(#bauble-red)" stroke="#ffd98a" strokeOpacity="0.45" strokeWidth="0.9"/>
        <path d="M7,84 Q22,78 37,84" fill="none" stroke="#ffe49e" strokeWidth="1.4" strokeOpacity="0.72"/>
        <circle cx="16" cy="77" r="3.4" fill="#ffffff" fillOpacity="0.42"/>
      </svg>

      {/* Far-right emerald pine glass bauble */}
      <svg className="noelBauble baubleC" viewBox="0 0 40 94">
        <defs>
          <radialGradient id="bauble-green" cx="35%" cy="32%" r="68%">
            <stop offset="0%" stopColor="#9cf2c6"/>
            <stop offset="50%" stopColor="#2c9e68"/>
            <stop offset="100%" stopColor="#125234"/>
          </radialGradient>
        </defs>
        <line x1="20" y1="0" x2="20" y2="48" stroke="#e8c374" strokeWidth="1.1" strokeOpacity="0.62"/>
        <rect x="16.5" y="47" width="7" height="4.5" rx="1.2" fill="#e8c374"/>
        <circle cx="20" cy="65" r="14" fill="url(#bauble-green)" stroke="#b6f5d4" strokeOpacity="0.42" strokeWidth="0.9"/>
        <circle cx="15" cy="59" r="2.8" fill="#ffffff" fillOpacity="0.42"/>
      </svg>
    </div>
  );
});

/**
 * Corner Holly Leaf & Berry sprig pinned on top-left of .heroVisual cover frame
 */
export const NoelHollyPin = memo(function NoelHollyPin() {
  return (
    <svg className="noelHollyPin" viewBox="0 0 56 48" aria-hidden="true">
      <defs>
        <linearGradient id="holly-leaf" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#46b87e"/>
          <stop offset="100%" stopColor="#1c6b44"/>
        </linearGradient>
      </defs>
      {/* Left holly leaf */}
      <path
        d="M24,22 C17,14 9,16 4,13 C6,20 4,26 11,29 C15,31 20,28 24,24 Z"
        fill="url(#holly-leaf)"
        stroke="#8ee8b8"
        strokeOpacity="0.42"
        strokeWidth="0.9"
      />
      {/* Bottom-right holly leaf */}
      <path
        d="M26,24 C34,19 42,22 48,20 C45,27 45,34 38,36 C33,38 28,33 25,26 Z"
        fill="url(#holly-leaf)"
        stroke="#8ee8b8"
        strokeOpacity="0.42"
        strokeWidth="0.9"
      />
      {/* 3 glossy crimson holly berries */}
      <circle cx="21" cy="24" r="4.4" fill="#d92e3c"/>
      <circle cx="28.5" cy="25.5" r="4.2" fill="#c92432"/>
      <circle cx="25" cy="19.5" r="4.6" fill="#f04856"/>
      <circle cx="23.5" cy="18" r="1.3" fill="#ffffff" fillOpacity="0.65"/>
      <circle cx="19.6" cy="22.6" r="1.1" fill="#ffffff" fillOpacity="0.55"/>
    </svg>
  );
});

/**
 * 4 subtle Christmas watermark emblems for the 4 file category cards
 * sprout (DOCS) -> Jingle Bell; sky (IMAGES) -> Christmas Tree; peach (MEDIA) -> Gift Box / Candy Cane; wisteria (OTHERS) -> Snowman
 */
export const NoelCategoryMotif = memo(function NoelCategoryMotif({kind}: {kind: "sprout" | "sky" | "peach" | "wisteria"}) {
  return (
    <svg className="noelCatMotif" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {kind === "sprout" && (
        /* Jingle Bell & Bow */
        <>
          <path d="M22,16 C18,11 12,13 14,18 C16,21 22,19 26,18"/>
          <path d="M42,16 C46,11 52,13 50,18 C48,21 42,19 38,18"/>
          <circle cx="32" cy="17" r="3"/>
          <path d="M20,44 C20,30 23,21 32,21 C41,21 44,30 44,44 L49,48 L15,48 Z"/>
          <path d="M28,48 A4,4 0 0 0 36,48"/>
        </>
      )}
      {kind === "sky" && (
        /* Starred Christmas Tree */
        <>
          <path d="M32,8 L34,13 L39,14 L35,17 L36,22 L32,19 L28,22 L29,17 L25,14 L30,13 Z"/>
          <path d="M32,20 L43,33 L37,33 L47,45 L39,45 L50,56 L14,56 L25,45 L17,45 L27,33 L21,33 Z"/>
        </>
      )}
      {kind === "peach" && (
        /* Festive Ribbon Gift Box */
        <>
          <rect x="14" y="28" width="36" height="26" rx="4"/>
          <rect x="11" y="21" width="42" height="7" rx="2.5"/>
          <line x1="32" y1="21" x2="32" y2="54"/>
          <line x1="14" y1="39" x2="50" y2="39"/>
          <path d="M32,21 C25,21 20,16 22,12 C24,9 29,12 32,21"/>
          <path d="M32,21 C39,21 44,16 42,12 C40,9 35,12 32,21"/>
        </>
      )}
      {kind === "wisteria" && (
        /* Winter Snowman with Top Hat */
        <>
          <circle cx="32" cy="26" r="8"/>
          <circle cx="32" cy="45" r="12"/>
          <path d="M23,18 L41,18 M26,18 L26,10 L38,10 L38,18"/>
          <path d="M25,33 C29,36 35,36 39,33 L41,41"/>
          <circle cx="32" cy="42" r="1.2" fill="currentColor"/>
          <circle cx="32" cy="48" r="1.2" fill="currentColor"/>
        </>
      )}
    </svg>
  );
});
