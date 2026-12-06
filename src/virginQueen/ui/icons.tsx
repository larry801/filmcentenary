import React from "react";

/**
 * The handful of line icons the board shows, as bare inline SVG.
 *
 * Material's icon set was the last MUI dependency in the view layer; these
 * stroke drawings keep the same meaning at 16 px without the package (or its
 * emotion runtime) in the bundle.  They are decorative: every control that
 * uses one carries its own `aria-label`.
 */

const PATHS: Record<string, string> = {
    add: "M8 3v10M3 8h10",
    remove: "M3 8h10",
    restart: "M13.5 8a5.5 5.5 0 1 1-1.8-4.1M13.5 1.5v3h-3",
    myLocation: "M8 2.2a5.8 5.8 0 1 1 0 11.6A5.8 5.8 0 0 1 8 2.2ZM8 6.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6ZM8 .8v2M8 13.2v2M.8 8h2M13.2 8h2",
    public: "M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM1.5 8h13M8 1.5c2 2 3 4 3 6.5s-1 4.5-3 6.5c-2-2-3-4-3-6.5s1-4.5 3-6.5Z",
    map: "M2 4l4-1.6 4 1.6 4-1.6v9.6L10 13.6 6 12l-4 1.6ZM6 2.4v9.6M10 4v9.6",
    layers: "M8 2l6 3-6 3-6-3 6-3ZM2.6 8.2 8 11l5.4-2.8M2.6 11 8 13.8 13.4 11",
};

export type VqIconName = keyof typeof PATHS;

export const VqIcon = ({name, className}: {name: VqIconName; className?: string}) =>
    <svg className={`vq-icon ${className ?? ""}`} viewBox="0 0 16 16" width="16" height="16"
        fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
        strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d={PATHS[name]}/>
    </svg>;

export type VqIconButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement>;

/** A square 44 px icon control for the map overlays; its child is the icon. */
export const VqIconButton = ({className, children, ...rest}: VqIconButtonProps) =>
    <button type="button" className={`vq-icon-btn ${className ?? ""}`} {...rest}>{children}</button>;
