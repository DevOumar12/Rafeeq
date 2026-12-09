import { LogOut, RotateCcw, Sparkles, X } from 'lucide-react';
import type { AvatarColorId, AvatarShape, PlayerAvatarConfig } from '../lib/ludoEngine';

export const AVATAR_EMOJIS = [
  '🤴', '👸', '🧕', '🧔', '🦁', '🦊',
  '🐼', '🦉', '👑', '🌙', '⭐', '💎',
];

export const AVATAR_SHAPES: { id: AvatarShape; label: string }[] = [
  { id: 'circle', label: 'دائري' },
  { id: 'rounded', label: 'مربع ناعم' },
  { id: 'hex', label: 'سداسي' },
  { id: 'shield', label: 'درع' },
];

export const AVATAR_COLORS: { id: AvatarColorId; label: string; gradient: string; ring: string }[] = [
  {
    id: 'berry',
    label: 'عنابي',
    gradient: 'from-[#C42573] to-[#87134B]',
    ring: 'ring-[#A2185B]',
  },
  {
    id: 'sky',
    label: 'أزرق',
    gradient: 'from-[#4AC3F3] to-[#1A84B8]',
    ring: 'ring-[#2DAAE1]',
  },
  {
    id: 'gold',
    label: 'ذهبي',
    gradient: 'from-[#F5C16C] to-[#C88A2B]',
    ring: 'ring-[#D4A373]',
  },
  {
    id: 'emerald',
    label: 'زمردي',
    gradient: 'from-[#34D399] to-[#059669]',
    ring: 'ring-[#10B981]',
  },
  {
    id: 'purple',
    label: 'بنفسجي',
    gradient: 'from-[#A78BFA] to-[#6D28D9]',
    ring: 'ring-[#8B5CF6]',
  },
  {
    id: 'amber',
    label: 'برتقالي',
    gradient: 'from-[#FB923C] to-[#EA580C]',
    ring: 'ring-[#F97316]',
  },
];

export function getShapeClass(shape: AvatarShape): string {
  switch (shape) {
    case 'rounded':
      return 'rounded-2xl';
    case 'hex':
      return 'avatar-shape-hex';
    case 'shield':
      return 'avatar-shape-shield';
    case 'circle':
    default:
      return 'rounded-full';
  }
}

export function getColorMeta(color: AvatarColorId) {
  return AVATAR_COLORS.find((c) => c.id === color) ?? AVATAR_COLORS[0];
}

export function PlayerAvatar({
  config,
  size = 'md',
  activeTurn = false,
  speaking = false,
  onClick,
}: {
  config: PlayerAvatarConfig;
  size?: 'sm' | 'md' | 'lg';
  activeTurn?: boolean;
  speaking?: boolean;
  onClick?: () => void;
}) {
  const colorMeta = getColorMeta(config.color);
  const shapeClass = getShapeClass(config.shape);
  const sizeClass =
    size === 'sm'
      ? 'w-10 h-10 text-xl'
      : size === 'lg'
        ? 'w-16 h-16 text-3xl'
        : 'w-12 h-12 text-2xl';

  const Wrapper = onClick ? 'button' : 'div';

  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`relative shrink-0 inline-flex items-center justify-center p-[2.5px] transition-transform ${
        onClick ? 'cursor-pointer active:scale-95' : ''
      } ${
        speaking
          ? 'scale-105 drop-shadow-[0_0_10px_rgba(45,170,225,0.7)]'
          : activeTurn
            ? 'scale-105 drop-shadow-[0_0_8px_rgba(162,24,91,0.55)]'
            : ''
      }`}
      aria-label={onClick ? 'تخصيص الأفاتار' : undefined}
    >
      <div
        className={`${sizeClass} ${shapeClass} bg-gradient-to-br ${colorMeta.gradient} flex items-center justify-center shadow-md border-2 border-white/80 dark:border-white/30 select-none`}
      >
        <span className="leading-none">{config.emoji}</span>
      </div>

      {/* Live Speaking Pulse Dot */}
      {speaking && (
        <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-[#34C759] border-2 border-white dark:border-[#181F33] animate-ping" />
      )}
    </Wrapper>
  );
}

interface SixGameSettingsModalProps {
  open: boolean;
  onClose: () => void;
  avatar: PlayerAvatarConfig;
  onChangeAvatar: (next: PlayerAvatarConfig) => void;
  inMatch: boolean;
  onRestartMatch?: () => void;
  onLeaveToLobby?: () => void;
}

export function SixGameSettingsModal({
  open,
  onClose,
  avatar,
  onChangeAvatar,
  inMatch,
  onRestartMatch,
  onLeaveToLobby,
}: SixGameSettingsModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-md max-h-[88vh] bg-white dark:bg-[#181F33] rounded-t-3xl sm:rounded-3xl border border-[#E8DCE3] dark:border-[#232D47] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#EFE5EB] dark:border-[#232D47] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#A2185B] dark:text-[#F279B2]" />
            <h3 className="text-sm font-bold">إعدادات لعبة Six (سيس)</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-[#FAF7F9] dark:bg-[#0F1423] flex items-center justify-center"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Live Avatar Preview */}
          <div className="flex flex-col items-center justify-center py-3 rounded-2xl bg-[#FAF7F9] dark:bg-[#0F1423] border border-[#E8DCE3] dark:border-[#232D47]">
            <PlayerAvatar config={avatar} size="lg" activeTurn />
            <p className="text-xs font-bold mt-2.5 text-[#1C252C] dark:text-white">
              أفاتارك في اللعبة
            </p>
            <p className="text-[11px] text-[#5C6B73] dark:text-[#8E9BB5]">
              يظهر لشريكك مباشرة أثناء اللعب الأونلاين
            </p>
          </div>

          {/* 1. Choose Avatar Character */}
          <div>
            <p className="text-xs font-bold text-[#5C6B73] dark:text-[#96A2BC] mb-2.5">
              اختر الأفاتار
            </p>
            <div className="grid grid-cols-6 gap-2">
              {AVATAR_EMOJIS.map((emoji) => {
                const selected = avatar.emoji === emoji;
                return (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => onChangeAvatar({ ...avatar, emoji })}
                    className={`h-11 rounded-xl text-xl flex items-center justify-center transition ${
                      selected
                        ? 'bg-[#A2185B]/15 border-2 border-[#A2185B] scale-105'
                        : 'bg-[#FAF7F9] dark:bg-[#0F1423] border border-[#E8DCE3] dark:border-[#232D47] hover:scale-105'
                    }`}
                  >
                    {emoji}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Choose Avatar Shape */}
          <div>
            <p className="text-xs font-bold text-[#5C6B73] dark:text-[#96A2BC] mb-2.5">
              اختر شكل الأفاتار
            </p>
            <div className="grid grid-cols-4 gap-2">
              {AVATAR_SHAPES.map(({ id, label }) => {
                const selected = avatar.shape === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onChangeAvatar({ ...avatar, shape: id })}
                    className={`py-2.5 px-2 rounded-xl flex flex-col items-center gap-1.5 border transition ${
                      selected
                        ? 'bg-[#A2185B]/15 border-[#A2185B] text-[#A2185B] dark:text-[#F279B2] font-bold'
                        : 'bg-[#FAF7F9] dark:bg-[#0F1423] border-[#E8DCE3] dark:border-[#232D47] text-[#5C6B73] dark:text-[#96A2BC]'
                    }`}
                  >
                    <span
                      className={`w-7 h-7 bg-gradient-to-br ${getColorMeta(avatar.color).gradient} ${getShapeClass(id)} block`}
                    />
                    <span className="text-[11px]">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Choose Avatar Frame Color */}
          <div>
            <p className="text-xs font-bold text-[#5C6B73] dark:text-[#96A2BC] mb-2.5">
              لون الإطار
            </p>
            <div className="grid grid-cols-6 gap-2">
              {AVATAR_COLORS.map((c) => {
                const selected = avatar.color === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onChangeAvatar({ ...avatar, color: c.id })}
                    className={`h-10 rounded-xl bg-gradient-to-br ${c.gradient} transition flex items-center justify-center ${
                      selected ? 'ring-3 ring-offset-2 ring-[#2DAAE1] dark:ring-offset-[#181F33] scale-105' : 'opacity-80 hover:opacity-100'
                    }`}
                    title={c.label}
                    aria-label={c.label}
                  />
                );
              })}
            </div>
          </div>

          {/* Match Actions when inside an active game */}
          {inMatch && (
            <div className="pt-3 border-t border-[#EFE5EB] dark:border-[#232D47] grid grid-cols-2 gap-2">
              {onRestartMatch && (
                <button
                  type="button"
                  onClick={() => {
                    onRestartMatch();
                    onClose();
                  }}
                  className="min-h-[44px] rounded-xl bg-[#FAF7F9] dark:bg-[#0F1423] border border-[#E8DCE3] dark:border-[#232D47] text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <RotateCcw className="w-4 h-4 text-[#2DAAE1]" />
                  <span>إعادة المباراة</span>
                </button>
              )}
              {onLeaveToLobby && (
                <button
                  type="button"
                  onClick={() => {
                    onLeaveToLobby();
                    onClose();
                  }}
                  className="min-h-[44px] rounded-xl bg-[#E11D48]/10 text-[#E11D48] dark:text-[#FB7185] text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <LogOut className="w-4 h-4" />
                  <span>تغيير نوع اللعب</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Done Button */}
        <div className="p-4 border-t border-[#EFE5EB] dark:border-[#232D47]">
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[48px] rounded-2xl bg-[#A2185B] hover:bg-[#87134B] text-white text-sm font-bold transition"
          >
            حفظ وإغلاق
          </button>
        </div>
      </div>
    </div>
  );
}
