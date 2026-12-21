import React, { useEffect, useRef, useState } from 'react';

const THEMES = [
  { id: 'dark', label: 'Dark', icon: '🌙', swatch: ['#0a0c10', '#38bdf8'] },
  { id: 'dracula', label: 'Dracula', icon: '🧛', swatch: ['#0d0b14', '#ff79c6'] },
  { id: 'light', label: 'Light', icon: '☀️', swatch: ['#f8fafc', '#0284c7'] },
  { id: 'sepia', label: 'Sepia', icon: '📜', swatch: ['#f4ecd8', '#0f766e'] },
];

function ThemeSwitcher({ theme, onChange }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const active = THEMES.find((t) => t.id === theme) || THEMES[0];

  useEffect(() => {
    if (!open) return;
    const handleClick = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  return (
    <div className="theme-switcher" ref={rootRef}>
      <button
        type="button"
        className="theme-toggle-btn"
        onClick={() => setOpen((o) => !o)}
        title="Choose theme"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span aria-hidden="true">{active.icon}</span> {active.label}
      </button>
      {open && (
        <ul className="theme-switcher-menu" role="listbox">
          {THEMES.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                role="option"
                aria-selected={t.id === theme}
                className={`theme-switcher-option ${t.id === theme ? 'active' : ''}`}
                onClick={() => {
                  onChange(t.id);
                  setOpen(false);
                }}
              >
                <span
                  className="theme-swatch"
                  style={{ background: `linear-gradient(135deg, ${t.swatch[0]}, ${t.swatch[1]})` }}
                  aria-hidden="true"
                />
                <span className="theme-switcher-label">
                  <span aria-hidden="true">{t.icon}</span> {t.label}
                </span>
                {t.id === theme && (
                  <span className="theme-switcher-check" aria-hidden="true">
                    ✓
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default ThemeSwitcher;
