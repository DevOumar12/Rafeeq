import { useState } from 'react';
import { Heart, Send, X } from 'lucide-react';
import { QUICK_CHEER_MESSAGES } from '../data/adhkar';
import { useRafeekStore } from '../store/useRafeekStore';

interface CheerModalProps {
  open: boolean;
  onClose: () => void;
}

export function CheerModal({ open, onClose }: CheerModalProps) {
  const { partner, sendCheer } = useRafeekStore();
  const [customMsg, setCustomMsg] = useState('');

  if (!open) return null;

  const handleQuickSend = async (msg: string) => {
    await sendCheer(msg);
    onClose();
  };

  const handleCustomSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (customMsg.trim().length < 2) return;
    await sendCheer(customMsg.trim());
    setCustomMsg('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-[#1B2430] rounded-3xl p-6 shadow-xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Heart className="w-5 h-5 text-[#D4A373] fill-current" />
            <h3 className="text-base font-bold">إرسال تشجيع إلى {partner?.fullName ?? 'شريكك'}</h3>
          </div>
          <button type="button" onClick={onClose} className="p-2 text-[#8C98A0]" aria-label="إغلاق">
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-[#5C6B73] dark:text-[#9BA8B4]">
          اختر عبارة جاهزة بضغطة واحدة أو اكتب رسالة تشجيع خاصة:
        </p>

        <div className="space-y-2">
          {QUICK_CHEER_MESSAGES.map((msg) => (
            <button
              key={msg}
              type="button"
              onClick={() => void handleQuickSend(msg)}
              className="w-full text-right min-h-[48px] px-4 py-2.5 rounded-xl bg-[#F7F5F0] dark:bg-[#121820] hover:bg-[#2E7D6B]/10 text-sm font-medium transition border border-[#E5E0D5] dark:border-[#2A3747]"
            >
              {msg}
            </button>
          ))}
        </div>

        <form onSubmit={handleCustomSubmit} className="flex items-center gap-2 pt-1">
          <input
            type="text"
            maxLength={150}
            value={customMsg}
            onChange={(e) => setCustomMsg(e.target.value)}
            placeholder="أو اكتب رسالة قصيرة..."
            className="flex-1 min-h-[48px] px-3.5 rounded-xl bg-[#F7F5F0] dark:bg-[#121820] border border-[#E5E0D5] dark:border-[#2A3747] text-sm focus:outline-none focus:border-[#2E7D6B]"
          />
          <button
            type="submit"
            disabled={customMsg.trim().length < 2}
            className="min-w-[48px] min-h-[48px] rounded-xl bg-[#2E7D6B] disabled:opacity-40 text-white flex items-center justify-center"
            aria-label="إرسال"
          >
            <Send className="w-5 h-5" />
          </button>
        </form>
      </div>
    </div>
  );
}
