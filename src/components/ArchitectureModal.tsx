import { useState } from 'react';
import { X, FolderTree, Cpu, Smartphone } from 'lucide-react';
import { ARCHITECTURE_DOCS, type ArchSection } from '../data/architectureDocs';

interface ArchitectureModalProps {
  onClose: () => void;
}

export function ArchitectureModal({ onClose }: ArchitectureModalProps) {
  const [activeTab, setActiveTab] = useState<ArchSection['id']>('folders');
  const current = ARCHITECTURE_DOCS.find((s) => s.id === activeTab) || ARCHITECTURE_DOCS[0];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-6 bg-[#050814]">
      <div className="w-full max-w-4xl max-h-[90dvh] flex flex-col unity-panel text-slate-100 rounded-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-white">
              Kerangka Teknis: Pikul Bareng: Rute Kargo
            </h2>
            <p className="text-xs text-slate-400">
              Web Mobile 3D Co-op 2 Pemain · Three.js PBR + WebRTC DataChannel + Gemini Selfie Chibi
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="flex items-center justify-center w-11 h-11 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="flex items-center gap-2 px-5 py-3 bg-[#090e1d] border-b border-slate-800 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('folders')}
            className={`flex items-center gap-2 min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              activeTab === 'folders' ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            <FolderTree className="w-4 h-4" />
            <span>(a) Struktur Folder & Modul</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('physics')}
            className={`flex items-center gap-2 min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              activeTab === 'physics' ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            <Cpu className="w-4 h-4" />
            <span>(b) State & Loop Fisika 2P</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('uiflow')}
            className={`flex items-center gap-2 min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              activeTab === 'uiflow' ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            <Smartphone className="w-4 h-4" />
            <span>(c) Alur Layar & UI Mobile</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-amber-300">{current.title}</h3>
            <p className="text-sm text-slate-300 mt-1">{current.subtitle}</p>
          </div>

          <div className="space-y-4">
            {current.blocks.map((block) => (
              <div key={block.heading} className="unity-subpanel rounded-xl p-4">
                <h4 className="text-sm font-bold text-white mb-1.5">{block.heading}</h4>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{block.detail}</p>
                {block.code && (
                  <pre className="mt-3 p-3 rounded-lg bg-slate-900 text-sky-300 text-[11px] sm:text-xs font-mono-num overflow-x-auto leading-relaxed border border-slate-800">
                    {block.code}
                  </pre>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
