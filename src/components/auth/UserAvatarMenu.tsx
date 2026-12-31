import { useEffect, useId, useRef, useState } from 'react';
import { LoaderCircle, LogOut, Settings, User } from 'lucide-react';
import { navigateApp, type AuthUser } from '../../auth/AuthContext';
import { UserAvatar } from './UserAvatar';

interface UserAvatarMenuProps {
  user: AuthUser;
  onSignOut: () => Promise<void>;
}

export function UserAvatarMenu({ user, onSignOut }: UserAvatarMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuId = useId();

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleNavigate = (path: string) => {
    setIsOpen(false);
    navigateApp(path);
  };

  const handleSignOutClick = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await onSignOut();
      setIsOpen(false);
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={menuId}
        aria-label={`Account menu for ${user.name}`}
        className={`flex shrink-0 cursor-pointer items-center justify-center rounded-full p-0.5 transition-transform duration-150 ease-out hover:scale-[1.04] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5e6f49] ${
          isOpen ? 'ring-2 ring-[#5e6f49]/45 ring-offset-1 ring-offset-[#f7f3ea]' : ''
        }`}
      >
        <UserAvatar name={user.name} email={user.email} avatarUrl={user.avatarUrl} size="md" />
      </button>

      {isOpen && (
        <div
          id={menuId}
          role="menu"
          aria-label="User account options"
          className="auth-dropdown-enter storybook-note-card absolute right-0 z-50 mt-2.5 w-[256px] origin-top-right overflow-hidden p-2 text-[#332b25] sm:w-[272px]"
        >
          <div className="flex items-center gap-3 px-2.5 py-2.5">
            <UserAvatar name={user.name} email={user.email} avatarUrl={user.avatarUrl} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-[#2d2620]">{user.name}</p>
              <p className="truncate text-xs text-[#6e6055]">{user.email}</p>
            </div>
          </div>

          <div className="my-1 h-px bg-[#6e5c4c]/15" role="separator" />

          <a
            href="/profile"
            role="menuitem"
            onClick={(event) => {
              event.preventDefault();
              handleNavigate('/profile');
            }}
            className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm font-medium text-[#3b332c] transition-colors hover:bg-[#e8eedd]/75 hover:text-[#2f3d21]"
          >
            <User className="h-4 w-4 shrink-0 text-[#5e6f49]" aria-hidden="true" />
            <span>My Profile</span>
          </a>

          <a
            href="/settings"
            role="menuitem"
            onClick={(event) => {
              event.preventDefault();
              handleNavigate('/settings');
            }}
            className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm font-medium text-[#3b332c] transition-colors hover:bg-[#e8eedd]/75 hover:text-[#2f3d21]"
          >
            <Settings className="h-4 w-4 shrink-0 text-[#5e6f49]" aria-hidden="true" />
            <span>Account Settings</span>
          </a>

          <div className="my-1 h-px bg-[#6e5c4c]/15" role="separator" />

          <button
            type="button"
            role="menuitem"
            disabled={signingOut}
            onClick={() => void handleSignOutClick()}
            className="flex min-h-[40px] w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm font-medium text-[#804843] transition-colors hover:bg-[#f4e4e0]/80 hover:text-[#5c2c28] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {signingOut ? (
              <LoaderCircle className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
            ) : (
              <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{signingOut ? 'Logging out…' : 'Log out'}</span>
          </button>
        </div>
      )}
    </div>
  );
}
