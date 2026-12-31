import { useEffect, useState } from 'react';

export type AvatarSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl';

interface UserAvatarProps {
  name: string;
  email?: string;
  avatarUrl?: string | null;
  size?: AvatarSize;
  className?: string;
}

const SIZE_CLASSES: Record<AvatarSize, string> = {
  sm: 'h-[32px] w-[32px] text-[11px]',
  md: 'h-[36px] w-[36px] text-[12px] sm:h-[42px] sm:w-[42px] sm:text-[13px]',
  lg: 'h-14 w-14 text-lg',
  xl: 'h-16 w-16 text-xl',
  '2xl': 'h-20 w-20 text-2xl sm:h-24 sm:w-24 sm:text-[28px]',
};

export function getInitials(name: string, email?: string): string {
  const cleanedName = name.trim();
  if (cleanedName) {
    const parts = cleanedName.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    return cleanedName.slice(0, 2).toUpperCase();
  }
  const emailPrefix = email?.split('@')[0]?.trim() ?? '';
  return (emailPrefix.slice(0, 2) || 'MS').toUpperCase();
}

function isRenderableHttpsUrl(raw: string | null | undefined): raw is string {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function UserAvatar({
  name,
  email,
  avatarUrl,
  size = 'md',
  className = '',
}: UserAvatarProps) {
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [avatarUrl]);

  const safeUrl = isRenderableHttpsUrl(avatarUrl) ? avatarUrl : null;
  const initials = getInitials(name, email);

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#5e6f49]/40 bg-gradient-to-br from-[#e7eedb] via-[#dce5cc] to-[#e9ddd0] font-semibold tracking-tight text-[#39482a] shadow-[0_1px_3px_rgba(62,50,40,0.12)] ${SIZE_CLASSES[size]} ${className}`}
    >
      {safeUrl && !imageFailed ? (
        <img
          src={safeUrl}
          alt={`${name} profile photo`}
          referrerPolicy="no-referrer"
          loading="eager"
          onError={() => setImageFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span aria-hidden="true" className="select-none leading-none">
          {initials}
        </span>
      )}
    </span>
  );
}
