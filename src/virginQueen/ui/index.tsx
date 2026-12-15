import React from "react";
import {cx} from "./cx";
import {paletteColor, sxToStyle} from "./sx";

/**
 * Virgin Queen's own UI kit — native elements, no component library.
 *
 * Every component here renders a plain button/select/dialog with a `.vq-*`
 * class from `ui.css`; the board's panels compose these instead of MUI's
 * Button/Chip/Stack/Select/Dialog.  Keeping the kit tiny means the board can
 * be server-rendered in tests with no theme provider and no portals.
 */

export {FormControl, InputLabel, MenuItem, Select, TextField, Tooltip} from "./field";
export type {FormControlProps, InputLabelProps, MenuItemProps, SelectProps, TextFieldProps, TooltipProps} from "./field";
export {cx} from "./cx";
export {VqIcon, VqIconButton} from "./icons";
export {useVQMediaQuery} from "./useMediaQuery";
export type {VqIconName, VqIconButtonProps} from "./icons";

/* ---------------------------------------------------------------- button */

type ButtonVariant = "outline" | "primary" | "text" | "danger";

export interface VqButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    /**
     * outline (default), primary, text, danger.  The MUI names the panels were
     * written against (`contained`, `outlined`) are accepted as aliases.
     */
    variant?: ButtonVariant | "contained" | "outlined";
    /** Compact control (panel rows, dock chips). */
    small?: boolean;
    block?: boolean;
    /** Renders `aria-pressed` for toggles, with the pressed fill. */
    pressed?: boolean;
    /** The legacy style subset the board was written against. */
    sx?: Record<string, unknown>;
}

const BUTTON_ALIAS: Record<string, ButtonVariant> = {
    contained: "primary", outlined: "outline", outline: "outline", primary: "primary", text: "text", danger: "danger",
};

export const VqButton = ({variant = "outline", small, block, pressed, sx, className, style, ...rest}: VqButtonProps) => {
    const tone = BUTTON_ALIAS[variant] ?? "outline";
    return <button type="button" {...rest}
        aria-pressed={pressed === undefined ? rest["aria-pressed"] : pressed}
        style={{...sxToStyle(sx), ...style}}
        className={cx("vq-btn", tone !== "outline" && `vq-btn--${tone}`, small && "vq-btn--sm",
            block && "vq-btn--block", pressed !== undefined && "vq-btn--pressable", className)} />;
};

/* ---------------------------------------------------------------- chip */

export interface VqChipProps {
    children?: React.ReactNode;
    /** MUI-compatible `label`; used when `children` is absent. */
    label?: React.ReactNode;
    tone?: "outline" | "filled" | "ok" | "owed";
    /** Adds a labelled remove control (the chip's small ×). */
    onDelete?: () => void;
    deleteLabel?: string;
    title?: string;
    className?: string;
    sx?: Record<string, unknown>;
    /** Makes the chip a toggle button (log filters). */
    onClick?: () => void;
    "aria-pressed"?: boolean;
}

export const VqChip = ({children, label, tone = "outline", onDelete, deleteLabel, title, className, sx,
    onClick, ...rest}: VqChipProps) => {
    const classes = cx("vq-chip", tone !== "outline" && `vq-chip--${tone}`,
        onClick !== undefined && "vq-chip--pressable", className);
    const content = <>{children ?? label}{onDelete !== undefined && <button type="button" onClick={onDelete}
        aria-label={deleteLabel ?? "remove"}>×</button>}</>;
    return onClick === undefined
        ? <span className={classes} title={title} style={sxToStyle(sx)}>{content}</span>
        : <button type="button" className={classes} title={title} style={sxToStyle(sx)}
            onClick={onClick} {...rest}>{content}</button>;
};

/* ---------------------------------------------------------------- layout */

export interface VqStackProps extends React.HTMLAttributes<HTMLDivElement> {
    /** column (default) or row. */
    direction?: "column" | "row";
    spacing?: "sm" | "md" | "lg";
    wrap?: boolean;
    between?: boolean;
    end?: boolean;
    /** MUI-compatible name for `wrap`. */
    useFlexGap?: boolean;
    sx?: Record<string, unknown>;
}

export const VqStack = ({direction = "column", spacing = "md", wrap, between, end, useFlexGap, sx, className, style, ...rest}: VqStackProps) => (
    <div {...rest} style={{...sxToStyle(sx), ...style}} className={cx(direction === "row" ? "vq-row" : "vq-stack",
        direction === "column" && spacing === "sm" && "vq-stack--sm",
        direction === "column" && spacing === "lg" && "vq-stack--lg",
        wrap && "vq-row--wrap", between && "vq-row--between", end && "vq-row--end", className)} />
);

/* ---------------------------------------------------------------- text */

const TEXT_TAG: Record<string, keyof React.JSX.IntrinsicElements> = {
    body: "span", caption: "span", label: "span", title: "h2", subtitle: "h3", strong: "strong",
};

export interface VqTextProps extends React.HTMLAttributes<HTMLElement> {
    variant?: "body" | "caption" | "label" | "title" | "subtitle" | "strong";
    /** Overrides the element the variant would pick. */
    as?: keyof React.JSX.IntrinsicElements;
    /** MUI-compatible element override ("p", "span", "div"). */
    component?: keyof React.JSX.IntrinsicElements;
    block?: boolean;
    muted?: boolean;
    error?: boolean;
    ok?: boolean;
    /** Palette name, as MUI's `color` prop took it (`error.main`, `text.secondary`). */
    color?: string;
    sx?: Record<string, unknown>;
}

export const VqText = ({variant = "body", as, component, block, muted, error, ok, color, sx, className, children, style, ...rest}: VqTextProps) => {
    const Tag = (as ?? component ?? TEXT_TAG[variant]) as React.ElementType;
    const tone = paletteColor(color);
    return <Tag {...rest} style={{...(tone !== undefined ? {color: tone} : {}), ...sxToStyle(sx), ...style}}
        className={cx("vq-text", `vq-text--${variant}`, block && "vq-text--block",
            muted && "vq-text--muted", error && "vq-text--error", ok && "vq-text--ok", className)}>{children}</Tag>;
};

/* ---------------------------------------------------------------- fields */

/*
 * The MUI-shaped form controls live in `./field`: the panels were written
 * against `FormControl`/`InputLabel`/`Select`/`MenuItem`/`TextField`, so those
 * names are re-exported at the top of this file over native elements.
 */

/* ---------------------------------------------------------------- group */

export interface VqGroupProps {
    title: React.ReactNode;
    /** Count of currently available actions; shown as a badge on the header. */
    available?: number;
    availableLabel?: string;
    children: React.ReactNode;
    defaultOpen?: boolean;
    /** Remember the open/closed state under this localStorage key. */
    storageKey?: string;
}

const readDisclosureOpen = (key: string | undefined, fallback: boolean | undefined): boolean | undefined => {
    if (key === undefined || typeof window === "undefined") return fallback;
    try {
        const stored = window.localStorage.getItem(`vq.disclosure.${key}`);
        return stored === null ? fallback : stored === "1";
    } catch {
        return fallback;
    }
};

/** Collapsible action group (the old MUI-free `details` disclosure). */
export const VqGroup = ({title, available, availableLabel, children, defaultOpen, storageKey}: VqGroupProps) => {
    const active = available !== undefined && available > 0;
    const [open, setOpen] = React.useState<boolean | undefined>(() => readDisclosureOpen(storageKey, defaultOpen));
    const remember = (next: boolean): void => {
        setOpen(next);
        if (storageKey === undefined) return;
        try {
            window.localStorage.setItem(`vq.disclosure.${storageKey}`, next ? "1" : "0");
        } catch {
            // Storage can be unavailable; toggling still works for this session.
        }
    };
    return <details className={cx("vq-disclosure", active && "vq-disclosure--available")}
        open={storageKey === undefined ? defaultOpen : open}
        onToggle={storageKey === undefined ? undefined : (event) => {
            const next = (event.currentTarget as HTMLDetailsElement).open;
            if (next !== open) remember(next);
        }}>
        <summary>{title}{active && <span className="vq-disclosure-badge"
            aria-label={availableLabel ?? String(available)}>{available}</span>}</summary>
        <div className="vq-disclosure-content">{children}</div>
    </details>;
};

/* ---------------------------------------------------------------- dialog */

export interface VqDialogProps {
    open: boolean;
    title: string;
    onClose: () => void;
    children?: React.ReactNode;
    actions?: React.ReactNode;
    /** Focus this element when the dialog opens. */
    autoFocus?: React.RefObject<HTMLElement | null>;
}

/** A modal confirmation.  Escape and a backdrop click cancel it. */
export const VqDialog = ({open, title, onClose, children, actions, autoFocus}: VqDialogProps) => {
    const titleId = React.useId();
    const ref = React.useRef<HTMLDivElement>(null);
    React.useEffect(() => {
        if (!open) return undefined;
        const onKey = (event: KeyboardEvent): void => {
            if (event.key === "Escape") {event.preventDefault(); onClose();}
        };
        window.addEventListener("keydown", onKey);
        (autoFocus?.current ?? ref.current)?.focus();
        return () => window.removeEventListener("keydown", onKey);
    }, [open, onClose, autoFocus]);
    if (!open) return null;
    return <div className="vq-backdrop" onMouseDown={(event) => {if (event.target === event.currentTarget) onClose();}}>
        <div className="vq-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={ref} tabIndex={-1}>
            <div className="vq-dialog__title" id={titleId}>{title}</div>
            {children}
            {actions !== undefined && <div className="vq-dialog__actions">{actions}</div>}
        </div>
    </div>;
};

/* ---------------------------------------------------------------- drawer / sheet */

export interface VqDrawerProps {
    open: boolean;
    onClose: () => void;
    title: React.ReactNode;
    children: React.ReactNode;
    /** Accessible name when `title` is not a string. */
    label?: string;
    className?: string;
    bodyClassName?: string;
}

/**
 * Right-hand drawer.  It stays mounted so its contents keep their state; while
 * closed it is `visibility: hidden`, which also keeps it out of the tab order
 * and out of Playwright's `:visible` set.
 */
export const VqDrawer = ({open, onClose, title, children, label, className, bodyClassName}: VqDrawerProps) => {
    const titleId = React.useId();
    React.useEffect(() => {
        if (!open) return undefined;
        const onKey = (event: KeyboardEvent): void => {
            if (event.key === "Escape" && !event.defaultPrevented) {event.preventDefault(); onClose();}
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open, onClose]);
    return <aside className={cx("vq-drawer", className)} data-open={open} aria-hidden={!open}
        role="dialog" aria-modal={open} aria-label={label} aria-labelledby={label === undefined ? titleId : undefined}
        inert={!open}>
        <div className="vq-drawer__head">
            <span className="vq-text vq-text--title" id={titleId}>{title}</span>
            <VqButton variant="text" small onClick={onClose} aria-label={label}>×</VqButton>
        </div>
        <div className={cx("vq-drawer__body", bodyClassName)}>{children}</div>
    </aside>;
};

export interface VqSheetProps {
    open: boolean;
    onClose: () => void;
    title: React.ReactNode;
    children: React.ReactNode;
    label?: string;
    className?: string;
    bodyClassName?: string;
    /** Extra controls beside the title (e.g. dock tabs). */
    headExtras?: React.ReactNode;
}

/** Bottom sheet for phones.  Same mounted-but-hidden contract as the drawer. */
export const VqSheet = ({open, onClose, title, children, label, className, bodyClassName, headExtras}: VqSheetProps) => {
    const titleId = React.useId();
    React.useEffect(() => {
        if (!open) return undefined;
        const onKey = (event: KeyboardEvent): void => {
            if (event.key === "Escape" && !event.defaultPrevented) {event.preventDefault(); onClose();}
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open, onClose]);
    return <section className={cx("vq-sheet", className)} data-open={open} aria-hidden={!open}
        role="dialog" aria-modal={open} aria-labelledby={titleId} aria-label={label} inert={!open}>
        <div className="vq-sheet__handle" aria-hidden="true"/>
        <div className="vq-sheet__head">
            <span className="vq-text vq-text--subtitle" id={titleId}>{title}</span>
            <span className="vq-row">{headExtras}
                <VqButton variant="text" small onClick={onClose} aria-label={label}>×</VqButton></span>
        </div>
        <div className={cx("vq-sheet__body", bodyClassName)}>{children}</div>
    </section>;
};

/* ---------------------------------------------------------------- toast */

export const VqToast = ({open, tone = "info", onClose, children}: {
    open: boolean;
    tone?: "info" | "error";
    onClose?: () => void;
    children: React.ReactNode;
}) => open ? <div className={cx("vq-toast", tone === "error" && "vq-toast--error")} role="status" aria-live="polite">
    <span className="vq-row">{children}{onClose !== undefined && <button type="button" className="vq-btn vq-btn--text vq-btn--sm"
        onClick={onClose} aria-label="close">×</button>}</span>
</div> : null;
