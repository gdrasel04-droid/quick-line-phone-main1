import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreVertical } from 'lucide-react';

export type PortalActionTone =
  | 'default'
  | 'indigo'
  | 'blue'
  | 'amber'
  | 'emerald'
  | 'rose'
  | 'purple'
  | 'teal';

export interface PortalActionMenuItem {
  id: string;
  label: string;
  sublabel?: string;
  icon?: React.ReactNode;
  tone?: PortalActionTone;
  disabled?: boolean;
  hidden?: boolean;
  dividerBefore?: boolean;
  compact?: boolean;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

export interface PortalActionMenuProps {
  items: PortalActionMenuItem[];
  header?: {
    title: string;
    badge?: string;
    badgeClassName?: string;
  };
  dark?: boolean;
  menuWidthClass?: string;
  buttonTitle?: string;
  buttonClassName?: string;
  iconSize?: 'sm' | 'md';
  onOpenChange?: (open: boolean) => void;
}

const LIGHT_TONE_CLASSES: Record<
  PortalActionTone,
  { row: string; iconWrap: string; label: string; sublabel: string }
> = {
  default: {
    row: 'text-slate-700 hover:bg-slate-50 hover:text-slate-900',
    iconWrap: 'bg-slate-100 text-slate-600',
    label: 'text-slate-800',
    sublabel: 'text-slate-400',
  },
  indigo: {
    row: 'text-slate-700 hover:bg-indigo-50 hover:text-indigo-900',
    iconWrap: 'bg-indigo-100 text-indigo-700',
    label: 'text-slate-800',
    sublabel: 'text-slate-400',
  },
  blue: {
    row: 'text-slate-700 hover:bg-blue-50 hover:text-blue-900',
    iconWrap: 'bg-blue-100 text-blue-700',
    label: 'text-slate-800',
    sublabel: 'text-slate-400',
  },
  amber: {
    row: 'text-slate-700 hover:bg-amber-50 hover:text-amber-900',
    iconWrap: 'bg-amber-100 text-amber-700',
    label: 'text-slate-800',
    sublabel: 'text-slate-400',
  },
  emerald: {
    row: 'text-emerald-800 hover:bg-emerald-50 hover:text-emerald-950',
    iconWrap: 'bg-emerald-100 text-emerald-700',
    label: 'text-emerald-800',
    sublabel: 'text-emerald-500',
  },
  rose: {
    row: 'text-rose-700 hover:bg-rose-50',
    iconWrap: 'bg-rose-100 text-rose-700',
    label: 'text-rose-700',
    sublabel: 'text-rose-400',
  },
  purple: {
    row: 'text-purple-800 hover:bg-purple-50 hover:text-purple-950',
    iconWrap: 'bg-purple-100 text-purple-700',
    label: 'text-slate-800',
    sublabel: 'text-slate-400',
  },
  teal: {
    row: 'text-teal-800 hover:bg-teal-50 hover:text-teal-950',
    iconWrap: 'bg-teal-100 text-teal-700',
    label: 'text-slate-800',
    sublabel: 'text-slate-400',
  },
};

const DARK_TONE_CLASSES: Record<
  PortalActionTone,
  { row: string; iconWrap: string; label: string; sublabel: string }
> = {
  default: {
    row: 'text-slate-200 hover:bg-slate-800 hover:text-white',
    iconWrap: 'bg-slate-800 text-slate-300',
    label: 'text-slate-100',
    sublabel: 'text-slate-400',
  },
  indigo: {
    row: 'text-indigo-200 hover:bg-indigo-500/15 hover:text-indigo-100',
    iconWrap: 'bg-indigo-500/20 text-indigo-300',
    label: 'text-indigo-100',
    sublabel: 'text-slate-400',
  },
  blue: {
    row: 'text-cyan-200 hover:bg-cyan-500/15 hover:text-cyan-100',
    iconWrap: 'bg-cyan-500/20 text-cyan-300',
    label: 'text-cyan-100',
    sublabel: 'text-slate-400',
  },
  amber: {
    row: 'text-amber-200 hover:bg-amber-500/15 hover:text-amber-100',
    iconWrap: 'bg-amber-500/20 text-amber-300',
    label: 'text-amber-100',
    sublabel: 'text-slate-400',
  },
  emerald: {
    row: 'text-emerald-200 hover:bg-emerald-500/15 hover:text-emerald-100',
    iconWrap: 'bg-emerald-500/20 text-emerald-300',
    label: 'text-emerald-200',
    sublabel: 'text-emerald-400/80',
  },
  rose: {
    row: 'text-rose-300 hover:bg-rose-500/15 hover:text-rose-200',
    iconWrap: 'bg-rose-500/20 text-rose-300',
    label: 'text-rose-300',
    sublabel: 'text-rose-400/80',
  },
  purple: {
    row: 'text-purple-200 hover:bg-purple-500/15 hover:text-purple-100',
    iconWrap: 'bg-purple-500/20 text-purple-300',
    label: 'text-purple-100',
    sublabel: 'text-slate-400',
  },
  teal: {
    row: 'text-teal-200 hover:bg-teal-500/15 hover:text-teal-100',
    iconWrap: 'bg-teal-500/20 text-teal-300',
    label: 'text-teal-100',
    sublabel: 'text-slate-400',
  },
};

export const PortalActionMenu: React.FC<PortalActionMenuProps> = ({
  items,
  header,
  dark = false,
  menuWidthClass = 'w-60',
  buttonTitle = 'Actions',
  buttonClassName,
  iconSize = 'md',
  onOpenChange,
}) => {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    maxHeight: number;
    openUpward: boolean;
  }>({
    top: 0,
    left: 0,
    maxHeight: 420,
    openUpward: false,
  });

  const visibleItems = items.filter((item) => !item.hidden);

  const setOpenState = (next: boolean) => {
    setOpen(next);
    onOpenChange?.(next);
  };

  const updatePosition = () => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const menuEl = menuRef.current;
    const menuWidth = menuEl?.offsetWidth || 240;
    const naturalHeight = menuEl?.scrollHeight || Math.min(420, visibleItems.length * 46 + 44);

    const spaceBelow = vh - rect.bottom - 10;
    const spaceAbove = rect.top - 10;
    const openUpward = spaceBelow < naturalHeight && spaceAbove > spaceBelow;

    const maxHeight = Math.max(160, Math.min(openUpward ? spaceAbove : spaceBelow, vh - 20));
    const renderedHeight = Math.min(naturalHeight, maxHeight);

    let top = openUpward ? rect.top - renderedHeight - 6 : rect.bottom + 6;
    top = Math.max(8, Math.min(top, vh - renderedHeight - 8));

    let left = rect.right - menuWidth;
    left = Math.max(8, Math.min(left, vw - menuWidth - 8));

    setCoords({ top, left, maxHeight, openUpward });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const raf = requestAnimationFrame(() => updatePosition());
    return () => cancelAnimationFrame(raf);
  }, [open, visibleItems.length]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (
        (triggerRef.current && triggerRef.current.contains(target)) ||
        (menuRef.current && menuRef.current.contains(target))
      ) {
        return;
      }
      setOpenState(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenState(false);
      }
    };

    const handleScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (menuRef.current && target && menuRef.current.contains(target)) {
        return;
      }
      setOpenState(false);
    };

    const handleResize = () => updatePosition();

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [open]);

  if (visibleItems.length === 0) return null;

  const tonePalette = dark ? DARK_TONE_CLASSES : LIGHT_TONE_CLASSES;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpenState(!open);
        }}
        title={buttonTitle}
        aria-haspopup="menu"
        aria-expanded={open}
        className={
          buttonClassName ||
          (dark
            ? `p-1.5 rounded-lg cursor-pointer transition-colors border ${
                open
                  ? 'bg-indigo-500/25 text-white border-indigo-400/60 shadow-xs'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800 border-slate-700 bg-slate-900/70'
              }`
            : `p-1.5 rounded-lg cursor-pointer transition-colors border ${
                open
                  ? 'bg-blue-50 text-blue-700 border-blue-300 shadow-xs ring-2 ring-blue-100'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100 border-slate-200 bg-white'
              }`)
        }
      >
        <MoreVertical className={iconSize === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              maxHeight: `${coords.maxHeight}px`,
              zIndex: 9999,
            }}
            className={`${menuWidthClass} rounded-xl shadow-2xl border py-1 text-xs text-left overflow-y-auto animate-in fade-in zoom-in-95 ${
              dark
                ? 'bg-[#0F172A] border-slate-700 divide-y divide-slate-800 text-slate-100'
                : 'bg-white border-slate-200 divide-y divide-slate-100 text-slate-800'
            }`}
          >
            {header && (
              <div
                className={`px-3 py-1.5 text-[10px] font-mono flex items-center justify-between gap-2 ${
                  dark ? 'bg-slate-900/90 text-slate-400' : 'bg-slate-50 text-slate-500'
                }`}
              >
                <span className={`font-bold truncate ${dark ? 'text-slate-100' : 'text-slate-800'}`}>
                  {header.title}
                </span>
                {header.badge && (
                  <span
                    className={`px-1.5 py-0.5 rounded font-bold uppercase text-[9px] shrink-0 ${
                      header.badgeClassName ||
                      (dark ? 'bg-slate-800 text-slate-200' : 'bg-slate-200 text-slate-700')
                    }`}
                  >
                    {header.badge}
                  </span>
                )}
              </div>
            )}

            <div className="py-1">
              {visibleItems.map((item) => {
                const styles = tonePalette[item.tone || 'default'];
                return (
                  <React.Fragment key={item.id}>
                    {item.dividerBefore && (
                      <div
                        className={`my-1 border-t ${dark ? 'border-slate-800' : 'border-slate-100'}`}
                      />
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      disabled={item.disabled}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (item.disabled) return;
                        setOpenState(false);
                        item.onClick(e);
                      }}
                      className={`w-full text-left px-3 transition-colors flex items-center gap-2.5 ${
                        item.compact ? 'py-1.5 pl-11 text-[11px]' : 'py-2'
                      } ${
                        item.disabled
                          ? dark
                            ? 'text-slate-600 cursor-not-allowed bg-slate-900/40'
                            : 'text-slate-300 cursor-not-allowed bg-slate-50/50'
                          : `${styles.row} cursor-pointer`
                      }`}
                    >
                      {item.icon && !item.compact && (
                        <div
                          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                            item.disabled
                              ? dark
                                ? 'bg-slate-800 text-slate-600'
                                : 'bg-slate-100 text-slate-300'
                              : styles.iconWrap
                          }`}
                        >
                          {item.icon}
                        </div>
                      )}
                      {item.icon && item.compact && (
                        <span className="shrink-0 opacity-75">{item.icon}</span>
                      )}
                      <div className="min-w-0 flex-1">
                        <div
                          className={`font-bold truncate ${
                            item.disabled ? '' : styles.label
                          }`}
                        >
                          {item.label}
                        </div>
                        {item.sublabel && (
                          <div
                            className={`text-[10px] truncate ${
                              item.disabled ? '' : styles.sublabel
                            }`}
                          >
                            {item.sublabel}
                          </div>
                        )}
                      </div>
                    </button>
                  </React.Fragment>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
