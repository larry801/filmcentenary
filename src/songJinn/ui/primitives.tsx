import React from "react";
import {Icon, IconName} from "./Icon";
import {useFocusTrap} from "./useFocusTrap";

export const cx = (...parts: Array<string | false | null | undefined>): string =>
  parts.filter(Boolean).join(" ");

/* ---------------------------------------------------------------- surface */

export interface SjSurfaceProps extends React.HTMLAttributes<HTMLDivElement> {
  locale?: string;
}

export const SjSurface = React.forwardRef<HTMLDivElement, SjSurfaceProps>(
  function SjSurface({className, locale, ...rest}, ref) {
    return (
      <div
        ref={ref}
        className={cx("sj-surface", className)}
        data-locale={locale}
        {...rest}
      />
    );
  },
);

/* ----------------------------------------------------------------- button */

export type SjButtonVariant = "primary" | "secondary" | "ghost" | "danger";

export interface SjButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: SjButtonVariant;
  block?: boolean;
  compact?: boolean;
}

export const SjButton = React.forwardRef<HTMLButtonElement, SjButtonProps>(
  function SjButton({variant = "secondary", block, compact, className, type = "button", ...rest}, ref) {
    return (
      <button
        ref={ref}
        type={type}
        className={cx("sj-btn", `sj-btn-${variant}`, block && "sj-btn-block", compact && "sj-btn-compact", className)}
        data-primary={variant === "primary" ? "true" : undefined}
        {...rest}
      />
    );
  },
);

/* ------------------------------------------------------------------- chip */

export type SjChipTone = "neutral" | "song" | "jin" | "owed" | "ok" | "muted";

export const SjChip = ({
  tone = "neutral",
  className,
  children,
  ...rest
}: React.HTMLAttributes<HTMLSpanElement> & {tone?: SjChipTone}) => (
  <span className={cx("sj-chip", `sj-chip-${tone}`, className)} {...rest}>
    {children}
  </span>
);

/* ------------------------------------------------------------------ panel */

export interface SjPanelProps {
  title?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  testId?: string;
  level?: 2 | 3;
}

export const SjPanel = ({title, actions, children, className, testId, level = 2}: SjPanelProps) => {
  const Heading = level === 2 ? "h2" : "h3";
  return (
    <section className={cx("sj-panel", className)} data-testid={testId}>
      {(title !== undefined || actions !== undefined) && (
        <header className="sj-panel-head">
          {title !== undefined && <Heading className="sj-panel-title">{title}</Heading>}
          {actions !== undefined && <div className="sj-panel-actions">{actions}</div>}
        </header>
      )}
      <div className="sj-panel-body">{children}</div>
    </section>
  );
};

/* ----------------------------------------------------------------- drawer */

export interface SjDrawerProps {
  side: "start" | "end";
  open: boolean;
  title: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  testId?: string;
  className?: string;
}

export const SjDrawer = ({side, open, title, onClose, children, testId, className}: SjDrawerProps) => {
  React.useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" && event.key !== "Esc") return;
      if (event.defaultPrevented) return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <aside
      className={cx("sj-drawer", `sj-drawer-${side}`, className)}
      data-open={open ? "true" : "false"}
      data-testid={testId}
      aria-hidden={!open}
      inert={!open}
    >
      <header className="sj-drawer-head">
        <h2 className="sj-drawer-title">{title}</h2>
        <button type="button" className="sj-icon-btn" aria-label="关闭" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      <div className="sj-drawer-body">{children}</div>
    </aside>
  );
};

/* ------------------------------------------------------------------- sheet */

export interface SjSheetProps {
  open: boolean;
  height?: "peek" | "half" | "full";
  title: React.ReactNode;
  onClose?: () => void;
  children: React.ReactNode;
  testId?: string;
  tabs?: React.ReactNode;
}

export const SjSheet = ({open, height = "half", title, onClose, children, testId, tabs}: SjSheetProps) => (
  <section
    className="sj-sheet"
    data-open={open ? "true" : "false"}
    data-height={height}
    data-testid={testId}
    aria-hidden={!open}
    inert={!open}
  >
    <header className="sj-sheet-head">
      <h2 className="sj-sheet-title">{title}</h2>
      {onClose !== undefined && (
        <button type="button" className="sj-icon-btn" aria-label="收起" onClick={onClose}>
          <Icon name="chevron" />
        </button>
      )}
    </header>
    {tabs !== undefined && <div className="sj-sheet-tabs">{tabs}</div>}
    <div className="sj-sheet-body">{children}</div>
  </section>
);

/* ------------------------------------------------------------------ dialog */

export interface SjDialogProps {
  open: boolean;
  title: React.ReactNode;
  children: React.ReactNode;
  actions?: React.ReactNode;
  onClose?: () => void;
  blocking?: boolean;
  testId?: string;
}

export const SjDialog = ({open, title, children, actions, onClose, blocking, testId}: SjDialogProps) => {
  const ref = useFocusTrap<HTMLDivElement>({active: open, onEscape: blocking ? undefined : onClose});
  if (!open) return null;
  return (
    <div className="sj-backdrop">
      <div
        ref={ref}
        className="sj-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === "string" ? title : undefined}
        data-testid={testId}
        tabIndex={-1}
      >
        <header className="sj-dialog-head">
          <h2 className="sj-dialog-title">{title}</h2>
          {!blocking && onClose !== undefined && (
            <button type="button" className="sj-icon-btn" aria-label="关闭" onClick={onClose}>
              <Icon name="close" />
            </button>
          )}
        </header>
        <div className="sj-dialog-body">{children}</div>
        {actions !== undefined && <footer className="sj-dialog-actions">{actions}</footer>}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------- icon button */

export const SjIconButton = ({
  icon,
  label,
  className,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {icon: IconName; label: string}) => (
  <button type="button" className={cx("sj-icon-btn", className)} aria-label={label} title={label} {...rest}>
    <Icon name={icon} size={16} />
  </button>
);

export {Icon};
