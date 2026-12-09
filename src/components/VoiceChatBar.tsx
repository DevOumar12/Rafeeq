import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, PhoneOff, Volume2, VolumeX } from 'lucide-react';
import { triggerHaptic } from '../lib/hardware';
import { isSupabaseConfigured } from '../lib/supabase';
import { CoupleVoiceSession, type VoiceStatus } from '../lib/voiceChat';
import { useRafeekStore } from '../store/useRafeekStore';

export function VoiceChatBar() {
  const { user, partner, couple, isDemoMode } = useRafeekStore();

  const [status, setStatus] = useState<VoiceStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [localSpeaking, setLocalSpeaking] = useState(false);
  const [remoteSpeaking, setRemoteSpeaking] = useState(false);
  const [partnerMuted, setPartnerMuted] = useState(false);

  const sessionRef = useRef<CoupleVoiceSession | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  const cloudEnabled = isSupabaseConfigured && !isDemoMode && Boolean(couple?.id && user?.id);

  // Clean up mic & WebRTC connection on unmount
  useEffect(() => {
    return () => {
      sessionRef.current?.stop();
      sessionRef.current = null;
    };
  }, []);

  // Sync speaker mute to remote audio element
  useEffect(() => {
    if (remoteAudioRef.current) {
      remoteAudioRef.current.muted = speakerMuted;
    }
  }, [speakerMuted]);

  const handleJoinVoice = async () => {
    if (!user || !couple) return;
    triggerHaptic(18);
    setError(null);
    setIsMuted(false);

    const session = new CoupleVoiceSession({
      coupleId: couple.id,
      userId: user.id,
      isInitiator: couple.partner1Id === user.id,
      callbacks: {
        onStatusChange: (nextStatus, err) => {
          setStatus(nextStatus);
          if (err !== undefined) setError(err);
        },
        onRemoteStream: (stream) => {
          if (remoteAudioRef.current) {
            remoteAudioRef.current.srcObject = stream;
            if (stream) {
              void remoteAudioRef.current.play().catch(() => {});
            }
          }
        },
        onLocalSpeaking: setLocalSpeaking,
        onRemoteSpeaking: setRemoteSpeaking,
        onPartnerMuted: setPartnerMuted,
      },
    });

    sessionRef.current = session;
    await session.start(cloudEnabled);
  };

  const handleLeaveVoice = () => {
    triggerHaptic(14);
    sessionRef.current?.stop();
    sessionRef.current = null;
    setIsMuted(false);
    setPartnerMuted(false);
  };

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    sessionRef.current?.setMuted(next);
    triggerHaptic(12);
  };

  const isActive = status === 'connecting' || status === 'connected' || status === 'local_preview';

  return (
    <div className="bg-white dark:bg-[#1B2430] rounded-2xl p-3.5 shadow-sm border border-[#E5E0D5] dark:border-[#263241] space-y-2.5">
      {/* Hidden audio element for partner's voice stream */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition ${
              isActive
                ? localSpeaking
                  ? 'bg-[#2E7D6B] text-white ring-4 ring-[#2E7D6B]/30'
                  : 'bg-[#2E7D6B]/15 text-[#2E7D6B] dark:text-[#7CD4BE]'
                : 'bg-[#F7F5F0] dark:bg-[#121820] text-[#5C6B73]'
            }`}
          >
            {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </div>

          <div className="min-w-0">
            <p className="text-xs font-bold truncate">
              {status === 'connected'
                ? `متصل صوتياً مع ${partner?.fullName ?? 'شريكك'} 🎙️`
                : status === 'connecting'
                  ? `في انتظار فتح ${partner?.fullName ?? 'شريكك'} للمايك...`
                  : status === 'local_preview'
                    ? 'المايك يعمل (وضع معاينة محلي) 🎙️'
                    : 'الدردشة الصوتية المباشرة'}
            </p>
            <p className="text-[11px] text-[#5C6B73] dark:text-[#9BA8B4] truncate">
              {status === 'connected'
                ? remoteSpeaking
                  ? `${partner?.fullName ?? 'شريكك'} يتحدث الآن...`
                  : partnerMuted
                    ? `${partner?.fullName ?? 'شريكك'} كتم المايك`
                    : 'صوت مشفر ومباشر بينكما'
                : status === 'local_preview'
                  ? localSpeaking
                    ? 'صوتك مسموع الآن 🟢 — اربط Supabase للبث بين جهازين'
                    : 'تحدث لاختبار المايك — اربط Supabase للبث بين جهازين'
                  : 'افتح المايك لتسمعا بعضكما أثناء اللعب'}
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        {!isActive ? (
          <button
            type="button"
            onClick={() => void handleJoinVoice()}
            className="min-h-[44px] px-4 rounded-xl bg-[#2E7D6B] hover:bg-[#256758] text-white text-xs font-bold flex items-center gap-1.5 shrink-0 transition"
          >
            <Mic className="w-4 h-4" />
            <span>فتح المايك</span>
          </button>
        ) : (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleMute}
              className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center transition ${
                isMuted
                  ? 'bg-[#D4A373]/25 text-[#8A5A2B] dark:text-[#E6BE94]'
                  : 'bg-[#2E7D6B]/15 text-[#2E7D6B] dark:text-[#7CD4BE]'
              }`}
              title={isMuted ? 'إلغاء كتم المايك' : 'كتم المايك'}
              aria-label={isMuted ? 'إلغاء كتم المايك' : 'كتم المايك'}
            >
              {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setSpeakerMuted((s) => !s)}
              className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center transition ${
                speakerMuted
                  ? 'bg-[#EFECE4] dark:bg-[#121820] text-[#8C98A0]'
                  : 'bg-[#F7F5F0] dark:bg-[#121820] text-[#5C6B73] dark:text-[#9BA8B4]'
              }`}
              title={speakerMuted ? 'تشغيل السماعة' : 'كتم السماعة'}
              aria-label={speakerMuted ? 'تشغيل السماعة' : 'كتم السماعة'}
            >
              {speakerMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={handleLeaveVoice}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-[#B55447]/15 text-[#B55447] dark:text-[#F09A8E] flex items-center justify-center transition"
              title="إغلاق المايك"
              aria-label="إغلاق المايك"
            >
              <PhoneOff className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Speaking Pills when Active */}
      {isActive && (
        <div className="flex items-center gap-2 pt-0.5">
          <span
            className={`text-[11px] px-2.5 py-1 rounded-full font-semibold transition ${
              localSpeaking
                ? 'bg-[#2E7D6B] text-white'
                : 'bg-[#F7F5F0] dark:bg-[#121820] text-[#5C6B73] dark:text-[#9BA8B4]'
            }`}
          >
            {user?.fullName ?? 'أنت'} {isMuted ? '(مكتوم)' : localSpeaking ? '🔊' : '•'}
          </span>

          <span
            className={`text-[11px] px-2.5 py-1 rounded-full font-semibold transition ${
              remoteSpeaking
                ? 'bg-[#D4A373] text-[#1C252C]'
                : 'bg-[#F7F5F0] dark:bg-[#121820] text-[#5C6B73] dark:text-[#9BA8B4]'
            }`}
          >
            {partner?.fullName ?? 'شريكك'}{' '}
            {status !== 'connected'
              ? '(بانتظار الاتصال)'
              : partnerMuted
                ? '(مكتوم)'
                : remoteSpeaking
                  ? '🔊'
                  : '•'}
          </span>
        </div>
      )}

      {error && (
        <p className="text-xs text-[#B55447] dark:text-[#F09A8E] bg-[#B55447]/10 px-3 py-2 rounded-xl">
          {error}
        </p>
      )}
    </div>
  );
}
