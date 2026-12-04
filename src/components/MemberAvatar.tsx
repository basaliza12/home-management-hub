import { useEffect, useState } from 'react';
import { FamilyMember } from '../types/hub';
import {
  getMemberPresenceLabel,
  isMemberEffectivelyOnline,
} from '../utils/presence';

interface MemberAvatarProps {
  member?: Pick<
    FamilyMember,
    'name' | 'photoUrl' | 'role' | 'isAdmin' | 'isOnline' | 'lastSeenAt'
  > | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  showOnlineStatus?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<MemberAvatarProps['size']>, string> = {
  xs: 'h-6 w-6 text-[10px] rounded-md',
  sm: 'h-8 w-8 text-xs rounded-lg',
  md: 'h-10 w-10 text-xs rounded-xl',
  lg: 'h-14 w-14 text-base rounded-xl',
  xl: 'h-20 w-20 text-xl rounded-2xl',
};

const ROLE_BG_CLASSES: Record<FamilyMember['role'], string> = {
  'System Administrator': 'bg-rose-800 text-white',
  'Head of Household': 'bg-teal-900 text-white',
  Parent: 'bg-indigo-700 text-white',
  Relative: 'bg-sky-700 text-white',
  Child: 'bg-amber-600 text-white',
  'Household Staff': 'bg-emerald-700 text-white',
};

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'HM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function isSafeAvatarSrc(src?: string): src is string {
  if (!src) return false;
  return (
    src.startsWith('data:image/') ||
    src.startsWith('/src/assets/') ||
    src.startsWith('https://')
  );
}

export function MemberAvatar({
  member,
  size = 'md',
  showOnlineStatus = false,
  className = '',
}: MemberAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [member?.photoUrl]);

  const name = member?.name ?? 'Member';
  const roleBg = member?.role ? ROLE_BG_CLASSES[member.role] : 'bg-teal-900 text-white';
  const sizeClass = SIZE_CLASSES[size];

  const content =
    !imgFailed && isSafeAvatarSrc(member?.photoUrl) ? (
      <img
        src={member.photoUrl}
        alt={`${name} profile photo`}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${sizeClass} object-cover border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shrink-0 ${className}`}
      />
    ) : (
      <div
        aria-label={`${name} avatar`}
        className={`${sizeClass} ${roleBg} inline-flex items-center justify-center font-display font-bold tracking-tight shrink-0 select-none ${className}`}
      >
        {getInitials(name)}
      </div>
    );

  if (!showOnlineStatus) return content;

  const isOnline = isMemberEffectivelyOnline(member);
  const presenceLabel = getMemberPresenceLabel(member);

  return (
    <div className="relative inline-flex shrink-0">
      {content}
      <span
        aria-label={presenceLabel}
        className={`absolute -bottom-0.5 -right-0.5 block h-3 w-3 rounded-full ring-2 ring-white dark:ring-slate-900 ${
          isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
        }`}
        title={presenceLabel}
      />
    </div>
  );
}
