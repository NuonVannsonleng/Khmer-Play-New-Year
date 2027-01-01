'use client';
import { type ReactNode, useEffect, useRef } from 'react';
import { Icon } from './Icon';
import { useT } from './hooks';

/** Native modal dialog: focus is trapped, Escape closes, and focus returns to the control that opened it. */
export function Dialog({
  title,
  onClose,
  children,
  kind = 'drawer',
  clear = false,
}: {
  title: string;
  onClose(): void;
  children: ReactNode;
  kind?: 'drawer' | 'sheet';
  clear?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    close = useRef(onClose),
    t = useT();
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const d = ref.current!,
      back = document.activeElement as HTMLElement | null;
    if (!d.open) d.showModal();
    const cancel = (e: Event) => {
      e.preventDefault();
      close.current();
    };
    d.addEventListener('cancel', cancel);
    return () => {
      d.removeEventListener('cancel', cancel);
      d.close();
      if (back?.isConnected) back.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`${kind} ${clear ? 'clear' : ''}`}
      aria-labelledby="dlg-title"
      onPointerDown={(e) => {
        if (e.target === ref.current && !clear) {
          const r = ref.current!.getBoundingClientRect();
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) onClose();
        }
      }}
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-page px-5 py-2">
        <h2 id="dlg-title" className="text-lg font-semibold">
          {title}
        </h2>
        <button className="icon-btn -mr-2" aria-label={t('nav.close')} onClick={onClose}>
          <Icon n="close" />
        </button>
      </div>
      <div className="px-5 pt-4 pb-8">{children}</div>
    </dialog>
  );
}
/** Segmented choice with real radio semantics. */
export function Segments<V extends string>({
  label,
  value,
  options,
  onChange,
  name,
}: {
  label: string;
  value: V;
  options: { v: V; label: string }[];
  onChange(v: V): void;
  name: string;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.v} className="relative">
            <input
              type="radio"
              name={name}
              className="peer absolute inset-0 opacity-0"
              checked={value === o.v}
              onChange={() => onChange(o.v)}
            />
            <span className="flex min-h-11 items-center rounded-xl border border-line bg-panel px-4 py-1 peer-checked:border-struct peer-checked:bg-struct peer-checked:text-page peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-struct">
              {o.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
export function Toggle({ label, note, on, onChange }: { label: string; note?: string; on: boolean; onChange(v: boolean): void }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center justify-between gap-4">
      <span>
        <span className="block font-medium">{label}</span>
        {note && <span className="block text-sm text-soft">{note}</span>}
      </span>
      <input type="checkbox" role="switch" className="peer sr-only" checked={on} onChange={(e) => onChange(e.target.checked)} />
      <span
        aria-hidden
        className="relative h-7 w-12 flex-none rounded-full border border-line bg-[var(--chip)] transition-colors peer-checked:border-struct peer-checked:bg-struct peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-struct before:absolute before:top-[3px] before:left-[3px] before:h-5 before:w-5 before:rounded-full before:bg-fg before:transition-transform peer-checked:before:translate-x-5 peer-checked:before:bg-page"
      />
    </label>
  );
}
export const Face = ({ id, size = 40, className = '' }: { id: string; size?: number; className?: string }) => (
  // Portraits are renders of the in-game models.
  // eslint-disable-next-line @next/next/no-img-element
  <img
    src={`/portraits/${id}.webp`}
    width={size}
    height={size}
    alt=""
    className={`flex-none rounded-full border border-line bg-[#cfe0ea] object-cover ${className}`}
    style={{ width: size, height: size }}
  />
);
