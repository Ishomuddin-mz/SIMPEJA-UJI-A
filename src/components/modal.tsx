"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";

interface Props {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Extra button beside the close button. */
  action?: ReactNode;
  /** Fixed row between the title and the scrolling content. */
  toolbar?: ReactNode;
  /** Buttons that stay visible below the scrolling content. */
  footer?: ReactNode;
  width?: string;
}

export function Modal({ title, onClose, children, action, toolbar, footer, width }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={heading}
      className="plate"
      style={{ "--width": width } as React.CSSProperties}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => event.target === dialog.current && onClose()}
    >
      <header className="flex items-center gap-2 px-5 pt-4 pb-2 short:pt-3 short:pb-1">
        <h2 id={heading} className="mr-auto text-2xl">
          {title}
        </h2>
        {action}
        <button type="button" onClick={onClose} aria-label="Tutup" className="brick brick-mist brick-square shrink-0">
          <X className="size-5" strokeWidth={3} />
        </button>
      </header>
      {toolbar && <div className="px-5 pb-2">{toolbar}</div>}
      <div className="min-h-0 grow overflow-y-auto overscroll-contain px-5 pt-2 pb-6 short:pt-1 short:pb-4">{children}</div>
      {footer && <footer className="flex flex-wrap gap-2 border-t-2 border-line px-5 pt-3 pb-5 short:pt-2 short:pb-3.5">{footer}</footer>}
    </dialog>
  );
}
