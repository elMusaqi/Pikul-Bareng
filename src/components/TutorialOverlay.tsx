import { useState } from 'react';
import { ArrowRight, CheckCircle2, HandHeart, Mic, Shield, Smile, Sparkles, X } from 'lucide-react';

interface TutorialOverlayProps {
  onComplete: () => void;
}

const STEPS = [
  {
    icon: Sparkles,
    title: '1. Kendali & Keseimbangan Kargo',
    desc: 'Gunakan Analog Kiri (atau WASD) untuk melangkah seirama bersama partner. Jaga jarak pegang agar kaca tidak retak atau balok tidak menyangkut!',
    tip: 'Papan kayu sempit butuh jalan lurus satu baris.',
    accent: 'text-amber-300',
  },
  {
    icon: Shield,
    title: '2. Tahan Beban & Tarik Partner',
    desc: 'Tekan TAHAN (Shift/E) saat mendarat, melewati angin kencang, atau saat salah satu kurir tergelincir dan bergantung di tepi jurang!',
    tip: 'Jika partner jatuh tapi masih pegang kargo, tahan & tarik ke tempat aman.',
    accent: 'text-sky-300',
  },
  {
    icon: HandHeart,
    title: '3. Lompat Sinkron & 6 Level Finish',
    desc: 'Lompat bersama (Space/LOMPAT) di batu berundak, tangga, dan turntable. Setiap level memiliki garis finish yang membuka zona musim/fantasi baru.',
    tip: 'Kumpulkan orb untuk memulihkan sedikit keutuhan muatan.',
    accent: 'text-emerald-300',
  },
  {
    icon: Smile,
    title: '4. Emoji Gerak & Voice Proximity',
    desc: 'Gunakan tombol Emoji untuk sapaan atau kode cepat yang tersinkron di kedua layar. Aktifkan Voice Mic agar suara partner terdengar lebih jelas saat berdekatan!',
    tip: 'Kamu bisa geser area kanan atas layar untuk atur sudut kamera.',
    accent: 'text-violet-300',
  },
];

export function TutorialOverlay({ onComplete }: TutorialOverlayProps) {
  const [stepIdx, setStepIdx] = useState(0);
  const step = STEPS[stepIdx];
  const Icon = step.icon;
  const isLast = stepIdx === STEPS.length - 1;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#050814] pointer-events-auto">
      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto unity-panel text-white rounded-2xl p-4 sm:p-5 space-y-3.5 sm:space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-[#2b2310] border-2 border-amber-400 flex items-center justify-center">
              <Icon className={`w-5 h-5 ${step.accent}`} />
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Tutorial Pemula ({stepIdx + 1}/{STEPS.length})
              </span>
              <h2 className="text-sm sm:text-base font-extrabold text-white leading-tight">{step.title}</h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onComplete}
            aria-label="Lewati tutorial"
            className="flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-300 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
            <span>Lewati</span>
          </button>
        </div>

        <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">{step.desc}</p>

        <div className="p-3 rounded-xl unity-subpanel flex items-start gap-2 text-[11px] text-amber-200">
          {stepIdx === 3 ? (
            <Mic className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          )}
          <span>{step.tip}</span>
        </div>

        {/* Step dots */}
        <div className="flex items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-1.5">
            {STEPS.map((s, idx) => (
              <button
                key={s.title}
                type="button"
                aria-label={`Langkah ${idx + 1}`}
                onClick={() => setStepIdx(idx)}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  idx === stepIdx ? 'w-6 bg-amber-400' : 'w-2 bg-slate-700 hover:bg-slate-600'
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              if (isLast) onComplete();
              else setStepIdx((i) => i + 1);
            }}
            className="flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl unity-cta-primary font-bold text-xs sm:text-sm cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>{isLast ? 'Mulai Main!' : 'Lanjut'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
