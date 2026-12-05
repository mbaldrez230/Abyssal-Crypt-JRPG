import React, { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { AudioFX } from '../game/audio';
import { usePWAInstall } from '../game/usePWAInstall';
import { ModalSheet } from './ModalSheet';

interface PWAInstallButtonProps {
  compact?: boolean;
  onInstalled?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  onInstalled,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={async () => {
          AudioFX.click();
          const ok = await install();
          if (ok && onInstalled) onInstalled();
        }}
        className={`inline-flex items-center justify-center gap-2 rounded-lg border border-[#d4a64a] bg-[#3d2c10] hover:bg-[#523b16] text-[#fff3d1] font-medium transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'min-h-[40px] px-3 text-xs' : 'min-h-[46px] px-4 text-sm w-full'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Install App</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          AudioFX.click();
          setShowGuide(true);
        }}
        className={`inline-flex items-center justify-center gap-2 rounded-lg border border-[#3c3659] bg-[#1e1a2e] hover:border-[#d4a64a] text-[#f1eadc] font-medium transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'min-h-[40px] px-3 text-xs' : 'min-h-[46px] px-4 text-sm w-full'
        }`}
      >
        <Smartphone className="w-4 h-4 shrink-0 text-[#d4a64a]" />
        <span>{compact ? 'Install' : isIOS ? 'Install on iOS' : 'Install on Android'}</span>
      </button>

      <ModalSheet
        open={showGuide}
        title={isIOS ? 'Install on iPhone / iPad' : 'Install on Android'}
        subtitle="Play offline in fullscreen standalone mode"
        size="narrow"
        onClose={() => setShowGuide(false)}
        footer={
          <button
            type="button"
            onClick={() => {
              AudioFX.click();
              setShowGuide(false);
            }}
            className="min-h-[44px] px-5 rounded-lg border border-[#d4a64a] bg-[#3d2c10] text-[#fff3d1] text-sm font-medium"
          >
            Done
          </button>
        }
      >
        {isIOS ? (
          <ol className="space-y-2.5 text-sm text-[#f1eadc] list-decimal list-inside leading-relaxed">
            <li>Open this app in Safari.</li>
            <li>Tap the Share icon in the browser toolbar.</li>
            <li>Scroll down and tap Add to Home Screen.</li>
            <li>Launch AbyssalCrypt directly from your home screen offline.</li>
          </ol>
        ) : (
          <ol className="space-y-2.5 text-sm text-[#f1eadc] list-decimal list-inside leading-relaxed">
            <li>Open this app URL in Chrome, Edge, or Brave on Android.</li>
            <li>Tap the three-dot browser menu in the top-right corner.</li>
            <li>Select Install app or Add to Home screen.</li>
            <li>Once installed, all game assets and saves work completely offline on your device.</li>
          </ol>
        )}
        <p className="text-xs text-[#9e97b3] leading-relaxed">
          All hero progress, inventory, and settings stay strictly on your device in IndexedDB and local storage. No account or cloud sync is used.
        </p>
      </ModalSheet>
    </>
  );
};
