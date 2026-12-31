import { useState } from 'react';
import { Download, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall.ts';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        onClick={install}
        className="flex h-9 items-center gap-1.5 border border-emerald-600/70 bg-emerald-950/50 px-2.5 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-900/60 whitespace-nowrap"
        title="Sancak Cephesi oyununu cihazına yükle"
      >
        <Download className="h-3.5 w-3.5" />
        <span className="hidden md:inline">Yükle</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          onClick={() => setShowIOSGuide(true)}
          className="flex h-9 items-center gap-1.5 border border-emerald-600/70 bg-emerald-950/50 px-2.5 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-900/60 whitespace-nowrap"
          title="Ana Ekrana Ekle"
        >
          <Download className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Yükle</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm border border-[#3a473c] bg-[#121713] p-5 text-[#eef1ec]">
              <div className="flex items-center justify-between border-b border-[#273129] pb-2.5">
                <h3 className="font-display text-xl font-bold tracking-wide">
                  iPhone / iPad’e Yükle
                </h3>
                <button
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 text-[#9fb09a] hover:text-white"
                  aria-label="Kapat"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-xs leading-relaxed text-[#cad3c6]">
                <li>1. Safari alt çubuğundaki <strong>Paylaş</strong> simgesine dokun.</li>
                <li>2. Aşağı kaydırıp <strong>Ana Ekrana Ekle</strong> seçeneğini seç.</li>
                <li>3. Sağ üstten <strong>Ekle</strong>’ye dokun; oyun tam ekran uygulama olarak açılır.</li>
              </ol>
              <button
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full bg-amber-600 py-2 text-xs font-bold text-[#111510] hover:bg-amber-500"
              >
                Tamam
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
    <div className="fixed bottom-3 left-3 z-[90] flex items-center gap-2 border border-amber-500/70 bg-[#1a1811]/95 px-3 py-1.5 text-xs font-medium text-amber-200 shadow-lg">
      <WifiOff className="h-3.5 w-3.5 text-amber-400" />
      <span>Çevrimdışı mod — bağlantı bekleniyor.</span>
    </div>
  );
}
