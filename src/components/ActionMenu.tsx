import React, { useLayoutEffect, useId, useRef, useState } from "react";
import "./ActionMenu.css";

/** A disclosure with native buttons, so Tab and Shift+Tab follow document order. */
export function ActionMenu({ label, children, active }: {
  label: string;
  children: React.ReactNode;
  active?: boolean;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const id = useId();

  useLayoutEffect(() => {
    if (!open || !panel.current || !trigger.current) return;
    const menu = panel.current;
    const anchor = trigger.current;
    const position = () => {
      const rect = anchor.getBoundingClientRect();
      const below = window.innerHeight - rect.bottom;
      const above = rect.top;
      const up = below < menu.scrollHeight + 24 && above > below;
      menu.style.maxHeight = Math.max(80, (up ? above : below) - 18) + "px";
      menu.style.left = Math.max(10, Math.min(rect.left, window.innerWidth - menu.offsetWidth - 10)) + "px";
      menu.style.top = (up ? rect.top - menu.offsetHeight - 6 : rect.bottom + 6) + "px";
    };
    const dismiss = (event: Event) => {
      if (!menu.contains(event.target as Node) && !anchor.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      anchor.focus({ preventScroll: true });
    };
    // The top layer keeps the controls accessible inside a scrolling toolbar.
    if (typeof menu.showPopover === "function") {
      menu.setAttribute("popover", "manual");
      menu.showPopover();
    }
    position();
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("focusin", dismiss, true);
    document.addEventListener("keydown", escape, true);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("focusin", dismiss, true);
      document.removeEventListener("keydown", escape, true);
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      if (menu.isConnected && menu.hasAttribute("popover")) menu.hidePopover();
    };
  }, [open]);

  return <>
    <button type="button" ref={trigger} className="action-menu-trigger" aria-expanded={open}
      data-active={active || undefined} aria-controls={open ? id : undefined} onClick={() => setOpen(value => !value)}>
      {label}<span aria-hidden="true">▾</span>
    </button>
    {open && <div id={id} className="action-menu-panel" role="group" aria-label={label} ref={panel}
      onClick={event => {
        const action = (event.target as HTMLElement).closest("button, a[href]");
        if (!action) return;
        if (action.tagName === "BUTTON") trigger.current?.focus({ preventScroll: true });
        setOpen(false);
      }}>{children}</div>}
  </>;
}
