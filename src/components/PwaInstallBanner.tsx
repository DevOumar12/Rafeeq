import { useEffect, useState } from 'react';
import { Download, Share, X, PlusSquare } from 'lucide-react';
import { isIosSafariWithoutStandalone } from '../lib/notifications';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/**
 * SRS FR-UI-01 & Section 11.2 Risk Management:
 * - Android/Desktop PWA install prompt banner
 * - iOS Safari interactive visual guide ("Share" -> "Add to Home Screen")
 */
export function PwaInstallBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [dismissed, setDismissed] = useState(
    () => typeof sessionStorage !== 'undefined' && sessionStorage.getItem('rafeek_pwa_dismissed') === '1'
  );

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);

    if (isIosSafariWithoutStandalone() && !dismissed) {
      setShowIosGuide(true);
    }

    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, [dismissed]);

  if (dismissed) return null;
  if (!deferredPrompt && !showIosGuide) return null;

  const dismiss = () => {
    setDismissed(true);
    sessionStorage.setItem('rafeek_pwa_dismissed', '1');
  };

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    dismiss();
  };

  return (
    <div className="mb-4 bg-white dark:bg-[#1B2430] border border-[#A2185B]/30 rounded-2xl p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#A2185B]/15 text-[#A2185B] dark:text-[#F279B2] flex items-center justify-center shrink-0">
            <Download className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold">ثبّت «رفيق» على شاشتك الرئيسية</h3>
            {showIosGuide ? (
              <div className="text-xs text-[#5C6B73] dark:text-[#9BA8B4] mt-1.5 space-y-1.5 leading-relaxed">
                <p>لتفعيل الإشعارات الفورية والعمل كالتطبيقات على iPhone:</p>
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-[#A2185B]">1.</span>
                  <span>اضغط على أيقونة المشاركة</span>
                  <Share className="w-3.5 h-3.5 inline text-[#A2185B]" />
                  <span>أسفل Safari</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-[#A2185B]">2.</span>
                  <span>اختر «إضافة إلى الشاشة الرئيسية»</span>
                  <PlusSquare className="w-3.5 h-3.5 inline text-[#A2185B]" />
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#5C6B73] dark:text-[#9BA8B4] mt-1">
                وصول أسرع للأذكار والمسبحة، دعم كامل دون إنترنت، وإشعارات تشجيع لحظية.
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={dismiss}
          className="p-1.5 text-[#8C98A0] hover:text-[#1C252C] dark:hover:text-white"
          aria-label="إغلاق"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {deferredPrompt && (
        <button
          type="button"
          onClick={handleInstall}
          className="mt-3 w-full min-h-[44px] rounded-xl bg-[#A2185B] hover:bg-[#87134B] text-white text-xs font-bold transition"
        >
          تثبيت التطبيق الآن
        </button>
      )}
    </div>
  );
}
