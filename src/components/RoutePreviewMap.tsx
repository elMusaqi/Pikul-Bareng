import { useMemo, useState } from 'react';
import { CloudRain, Compass, Flag, ShieldAlert, Snowflake, Sun, Wind } from 'lucide-react';
import type { RouteThemeId, WeatherStage } from '../types/game';
import { ROUTE_CONFIGS } from '../data/routes';
import { getBiomeSequence } from '../game/weatherSystem';

interface RoutePreviewMapProps {
  routeId: RouteThemeId;
}

const OBSTACLE_PROFILES: Record<RouteThemeId, { obstacles: string[]; strategy: string }> = {
  autumn: {
    obstacles: ['Jembatan Kayu Sempit (Jalan Lurus)', 'Batu Berundak', 'Bandul Arcane', 'Palang Ayun'],
    strategy: 'Luruskan barisan di jembatan sempit agar muatan tidak tersangkut dan waspadai ayunan bandul di atas jurang.',
  },
  summer: {
    obstacles: ['Batu Berundak Tinggi', 'Pijakan Rapuh Bergetar', 'Turntable Putar', 'Jembatan Jurang Ngarai'],
    strategy: 'Jangan berhenti lama di pijakan rapuh oranye; tahan dorongan kargo saat menuruni ngarai terjal.',
  },
  rain: {
    obstacles: ['Genangan Air Licin', 'Jembatan Sempit', 'Kristal Berputar', 'Tangga Basah'],
    strategy: 'Permukaan licin menurunkan traksi (0.74x). Kurangi kecepatan sebelum belok dan hindari sapuan kristal berputar.',
  },
  snow: {
    obstacles: ['Lapisan Es Licin', 'Batu Undak Kristal', 'Lift Naik-Turun', 'Pilar Rune Denyut'],
    strategy: 'Es memiliki gesekan sangat rendah (0.65x). Bergerak serempak dan tunggu denyut pilar rune mereda sebelum melompat.',
  },
  floating_ruins: {
    obstacles: ['Gravitasi Ringan 0.72x', 'Bandul Arcane Jurang', 'Kristal Berputar', 'Arus Angin Samping'],
    strategy: 'Lompatan melayang lebih lama; tahan arah berlawanan arus angin sambil hindari bandul arcane di udara.',
  },
  rune_bridge: {
    obstacles: ['Jembatan Rune Berkedip', 'Pilar Rune Denyut', 'Bandul Arcane', 'Pijakan Rapuh'],
    strategy: 'Amati cahaya kuning sebelum jembatan rune padam sementara, lalu lompat bersama melewati pilar berdenyut.',
  },
  magic_forest: {
    obstacles: ['Jamur Pegas Elastis', 'Kristal Berputar', 'Jembatan Akar Sempit', 'Pilar Rune Denyut'],
    strategy: 'Gunakan pantulan jamur pegas dengan ritme stabil agar kaca atau perabot tidak terhentak keras.',
  },
};

// 6 serpentine SVG segments matching the 6-level expedition route
const SEGMENT_PATHS = [
  { d: 'M 24 114 L 78 114 Q 90 114 90 100 L 90 66', labelPos: { x: 56, y: 101 }, cpPos: { x: 90, y: 66 } },
  { d: 'M 90 66 L 90 34 Q 90 22 104 22 L 152 22', labelPos: { x: 122, y: 36 }, cpPos: { x: 152, y: 22 } },
  { d: 'M 152 22 L 178 22 Q 192 22 192 36 L 192 86', labelPos: { x: 175, y: 58 }, cpPos: { x: 192, y: 86 } },
  { d: 'M 192 86 L 192 102 Q 192 114 206 114 L 252 114', labelPos: { x: 224, y: 101 }, cpPos: { x: 252, y: 114 } },
  { d: 'M 252 114 L 274 114 Q 288 114 288 100 L 288 46', labelPos: { x: 274, y: 76 }, cpPos: { x: 288, y: 46 } },
  { d: 'M 288 46 L 288 32 Q 288 22 302 22 L 356 22', labelPos: { x: 326, y: 36 }, cpPos: { x: 356, y: 22 } },
];

function WeatherMiniIcon({ stage }: { stage: WeatherStage }) {
  if (stage === 'rainy' || stage === 'storm') return <CloudRain className="w-3.5 h-3.5 text-sky-300" />;
  if (stage === 'snowy') return <Snowflake className="w-3.5 h-3.5 text-cyan-200" />;
  if (stage === 'windy') return <Wind className="w-3.5 h-3.5 text-amber-300" />;
  return <Sun className="w-3.5 h-3.5 text-amber-300" />;
}

export function RoutePreviewMap({ routeId }: RoutePreviewMapProps) {
  const route = ROUTE_CONFIGS[routeId];
  const biomes = useMemo(() => getBiomeSequence(routeId), [routeId]);
  const [hoveredZone, setHoveredZone] = useState<number | null>(null);

  const activeIdx = hoveredZone ?? 0;
  const activeBiome = biomes[activeIdx];
  const activeInfo = OBSTACLE_PROFILES[activeBiome.id];
  const segLen = Math.round(route.lengthMeters / 6);
  const startM = activeIdx * segLen;
  const endM = activeIdx === 5 ? route.lengthMeters : (activeIdx + 1) * segLen;

  return (
    <div className="unity-subpanel rounded-2xl p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Compass className="w-4 h-4 text-sky-400 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-xs font-extrabold text-white truncate">Peta Ekspedisi 6 Level</h2>
            <p className="text-[10px] text-slate-400 truncate">
              Ketuk segmen untuk lihat rintangan & garis finish tiap level
            </p>
          </div>
        </div>
        <div className="text-[11px] font-mono-num font-extrabold text-amber-300 shrink-0 whitespace-nowrap">
          {route.lengthMeters}m · 6 Level
        </div>
      </div>

      <div className="relative rounded-xl bg-slate-950 border-2 border-[#050812] p-2">
        <svg viewBox="0 0 380 138" className="w-full h-28 sm:h-32 overflow-visible">
          <g stroke="#1e293b" strokeWidth="1" strokeDasharray="3 4">
            <line x1="16" y1="34" x2="364" y2="34" />
            <line x1="16" y1="72" x2="364" y2="72" />
            <line x1="16" y1="110" x2="364" y2="110" />
            <line x1="90" y1="12" x2="90" y2="128" />
            <line x1="192" y1="12" x2="192" y2="128" />
            <line x1="288" y1="12" x2="288" y2="128" />
          </g>

          {SEGMENT_PATHS.map((seg, idx) => {
            const b = biomes[idx];
            const isHovered = hoveredZone === idx;
            return (
              <g
                key={`${b.id}-${idx}`}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredZone(idx)}
                onMouseLeave={() => setHoveredZone(null)}
                onClick={() => setHoveredZone(hoveredZone === idx ? null : idx)}
                role="button"
                tabIndex={0}
                aria-label={`Level ${idx + 1}: ${b.levelTitle}`}
                onFocus={() => setHoveredZone(idx)}
              >
                <path d={seg.d} fill="none" stroke="transparent" strokeWidth="22" strokeLinecap="round" />
                {isHovered && (
                  <path
                    d={seg.d}
                    fill="none"
                    stroke={b.accentHex}
                    strokeOpacity={0.35}
                    strokeWidth="13"
                    strokeLinecap="round"
                  />
                )}
                <path
                  d={seg.d}
                  fill="none"
                  stroke={b.accentHex}
                  strokeWidth={isHovered ? 7.5 : 5.5}
                  strokeLinecap="round"
                />
                <text
                  x={seg.labelPos.x}
                  y={seg.labelPos.y}
                  textAnchor="middle"
                  fill={isHovered ? '#ffffff' : '#cbd5e1'}
                  fontSize="8.5"
                  fontWeight="700"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                >
                  Lv{idx + 1}
                </text>
              </g>
            );
          })}

          <g transform="translate(24, 114)">
            <circle r="6" fill="#10b981" stroke="#020617" strokeWidth="2" />
            <text y="16" textAnchor="middle" fill="#6ee7b7" fontSize="8" fontWeight="700">
              START
            </text>
          </g>

          {SEGMENT_PATHS.slice(0, 5).map((seg, idx) => (
            <g
              key={`fin-${idx}`}
              transform={`translate(${seg.cpPos.x}, ${seg.cpPos.y})`}
              className="cursor-pointer"
              onMouseEnter={() => setHoveredZone(idx + 1)}
              onClick={() => setHoveredZone(idx + 1)}
            >
              <circle r="5.5" fill="#fbbf24" stroke="#020617" strokeWidth="1.8" />
              <text x="0" y="-9" textAnchor="middle" fill="#fde68a" fontSize="8" fontWeight="700">
                F{idx + 1}
              </text>
            </g>
          ))}

          <g transform="translate(356, 22)">
            <circle r="7" fill="#f43f5e" stroke="#ffffff" strokeWidth="2" />
            <text y="17" textAnchor="middle" fill="#fda4af" fontSize="8.5" fontWeight="700">
              FINISH
            </text>
          </g>
        </svg>

        <div
          className="mt-1.5 p-2 rounded-xl bg-slate-900 border text-xs transition-colors"
          style={{ borderColor: hoveredZone !== null ? activeBiome.accentHex : '#1e293b' }}
        >
          <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
            <div className="flex items-center gap-1.5 font-bold text-white text-[11px]">
              <WeatherMiniIcon stage={activeBiome.weatherStage} />
              <span>
                Level {activeIdx + 1}/6: {activeBiome.levelTitle}
              </span>
            </div>
            <div className="text-[10px] font-mono-num text-slate-300">
              {startM}m–{endM}m · {activeBiome.weatherLabel}
            </div>
          </div>

          <div className="flex items-start gap-1.5 text-[10px] text-amber-200 mb-0.5">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
            <span>{activeInfo.obstacles.join(' · ')}</span>
          </div>

          <div className="flex items-start gap-1.5 text-[10px] text-emerald-300">
            <Flag className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-400" />
            <span>{activeInfo.strategy}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
