import { useState } from 'react';
import { Download, Smartphone, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs sm:text-sm font-bold transition-colors shadow-sm cursor-pointer whitespace-nowrap shrink-0"
      >
        <Download className="w-4 h-4" />
        <span>Pasang Aplikasi</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-emerald-300 border-2 border-emerald-400 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
        >
          <Smartphone className="w-4 h-4" />
          <span>Pasang di iOS</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#050814] p-4">
            <div className="w-full max-w-sm rounded-2xl unity-panel p-5 text-white shadow-2xl">
              <h3 className="text-base font-bold mb-2">Pasang Pikul Bareng di iPhone / iPad</h3>
              <p className="text-xs text-slate-300 leading-relaxed mb-4">
                1. Ketuk tombol <strong>Bagikan (Share)</strong> di bilah Safari.<br />
                2. Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[44px] rounded-xl bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
              >
                Mengerti
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-500 px-3 py-2 text-xs font-bold text-slate-950 shadow-lg pointer-events-none">
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>Mode Offline · Data cache aktif (Latihan Solo tersedia)</span>
    </div>
  );
}
