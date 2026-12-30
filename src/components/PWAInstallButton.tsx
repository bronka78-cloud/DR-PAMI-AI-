import { useState } from 'react';
import { Download, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

const LOGO_URL = '/src/assets/images/dr_pami_logo_mark_1798663471549.jpg';

interface PWAInstallButtonProps {
  variant?: 'hero' | 'subtle';
}

export function PWAInstallButton({ variant = 'subtle' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  async function handleClick() {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) return;
      return;
    }
    setShowGuide(true);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={
          variant === 'hero'
            ? 'px-5 py-3 text-sm font-medium text-neutral-200 border border-white/20 rounded-md hover:bg-white/10 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0'
            : 'inline-flex items-center gap-1.5 text-xs text-neutral-300 hover:text-amber-400 transition-colors whitespace-nowrap shrink-0'
        }
      >
        <Download className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
        <span>Instalar app</span>
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-md bg-[#13161B] border border-white/15 rounded-lg p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <img
                  src={LOGO_URL}
                  alt="Logotipo DR PAMI AI"
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-lg object-cover border border-white/10 shrink-0"
                />
                <div>
                  <h3 id="pwa-guide-title" className="text-lg font-semibold text-white">
                    Instalar DR PAMI AI
                  </h3>
                  <p className="text-xs text-neutral-400">
                    Adicione o logotipo ao ecrã principal
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Fechar instruções"
                onClick={() => setShowGuide(false)}
                className="p-1.5 text-neutral-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-5 space-y-2.5 text-sm text-neutral-200 leading-relaxed list-decimal list-inside">
                <li>Toque no ícone <strong>Compartilhar</strong> na barra inferior do Safari.</li>
                <li>Role para baixo e toque em <strong>Adicionar à Tela de Início</strong>.</li>
                <li>Confirme em <strong>Adicionar</strong> para abrir como app com o logotipo DR PAMI AI.</li>
              </ol>
            ) : (
              <ol className="mt-5 space-y-2.5 text-sm text-neutral-200 leading-relaxed list-decimal list-inside">
                <li>No Google Chrome, toque nos <strong>3 pontinhos</strong> no canto superior direito.</li>
                <li>Escolha <strong>Instalar app</strong> ou <strong>Adicionar à tela inicial</strong>.</li>
                <li>Confirme para fixar o ícone dourado <strong>DR PAMI AI</strong> no ecrã principal.</li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full py-2.5 text-sm font-semibold bg-amber-500 text-[#0B0D10] rounded-md hover:bg-amber-400 transition-colors"
            >
              Entendi
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineBanner() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-md bg-amber-500 px-3.5 py-2 text-xs font-semibold text-[#0B0D10] shadow-lg"
    >
      <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>Sem conexão — exibindo conteúdo salvo localmente.</span>
    </div>
  );
}
