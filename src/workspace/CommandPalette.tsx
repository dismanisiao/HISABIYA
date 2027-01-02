import { useEffect, useRef, useState } from "react";
import type { Page } from "./Sidebar";

type Command = { title: string; detail: string; category: string; page: string };

export function CommandPalette({ open, query, matches, onQuery, onClose, onSelect }: {
  open: boolean;
  query: string;
  matches: Command[];
  onQuery: (value: string) => void;
  onClose: () => void;
  onSelect: (command: Command & { page: Page }) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [active, setActive] = useState(0);
  useEffect(() => {
    if (open && dialog.current && !dialog.current.open) {
      dialog.current.showModal();
      input.current?.focus();
    } else if (!open && dialog.current?.open) {
      dialog.current.close();
    }
  }, [open]);
  const choose = (command: Command) => {
    onClose();
    onSelect(command as Command & { page: Page });
  };
  return (
    <dialog className="command-palette" ref={dialog} onClose={onClose} onClick={event => { if (event.target === dialog.current) onClose(); }}>
      <div className="command-palette-box">
        <label className="command-search"><span aria-hidden="true">⌕</span><input ref={input} value={query} onChange={event => { setActive(0); onQuery(event.target.value); }} placeholder="Search pages and actions…" aria-label="Search pages and actions" onKeyDown={event => {
          if (event.key === "ArrowDown") { event.preventDefault(); setActive(index => Math.min(index + 1, matches.length - 1)); }
          if (event.key === "ArrowUp") { event.preventDefault(); setActive(index => Math.max(0, index - 1)); }
          if (event.key === "Enter" && matches[active]) { event.preventDefault(); choose(matches[active]); }
        }} /><kbd>ESC</kbd></label>
        <div className="command-results" role="listbox" aria-label="Matching actions">
          {matches.length ? matches.map((item, index) => <button key={`${item.title}-${item.page}`} role="option" aria-selected={index === active} className={index === active ? "active" : ""} onMouseEnter={() => setActive(index)} onClick={() => choose(item)}><span><strong>{item.title}</strong><small>{item.detail}</small></span><em>{item.category}</em></button>) : <p className="command-no-results">No matching actions. Try “sale”, “journal”, or “inventory”.</p>}
        </div>
        <footer><span>↑↓ Navigate</span><span>↵ Open action</span><span>ESC Close</span></footer>
      </div>
    </dialog>
  );
}
