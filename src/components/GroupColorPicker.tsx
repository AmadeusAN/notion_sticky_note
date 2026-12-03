import { useEffect, useRef, useState } from "react";
import { useLocale } from "../stores/languageStore";
import { GROUP_COLORS, groupColorSwatch, normalizeGroupColor } from "../services/groupColors";
import type { GroupColorId } from "../types";

interface Props {
  color?: GroupColorId | null;
  disabled?: boolean;
  onChange: (color: GroupColorId) => void;
  align?: "left" | "right";
  label?: string;
}

export function GroupColorPicker({
  color,
  disabled = false,
  onChange,
  align = "left",
  label,
}: Props) {
  const l = useLocale();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const current = normalizeGroupColor(color);
  const swatch = groupColorSwatch(current);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  return (
    <span
      ref={wrapRef}
      className="group-color-picker"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className="group-color-dot-btn"
        data-color={current}
        aria-label={label ?? l.t("分组颜色")}
        aria-expanded={open}
        aria-haspopup="listbox"
        title={label ?? l.t("分组颜色")}
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          if (!disabled) setOpen((v) => !v);
        }}
      >
        <span className="group-color-dot-swatch" style={{ background: swatch }} />
      </button>
      {open && (
        <div
          className={`group-color-popover align-${align}`}
          role="listbox"
          aria-label={l.t("分组颜色")}
        >
          {GROUP_COLORS.map((item) => {
            const active = item.id === current;
            const title = l.t(item.labelKey);
            return (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={active}
                aria-label={title}
                title={title}
                className={`group-color-option${active ? " active" : ""}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onChange(item.id);
                  setOpen(false);
                }}
              >
                <span className="group-color-option-dot" style={{ background: item.swatch }}>
                  {active && <span className="group-color-check">✓</span>}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </span>
  );
}
