import React from "react";

export type IconName =
  | "menu"
  | "close"
  | "chevron"
  | "plus"
  | "minus"
  | "search"
  | "info"
  | "hand"
  | "orders"
  | "log"
  | "map"
  | "check"
  | "back"
  | "forward";

const PATHS: Record<IconName, React.ReactNode> = {
  menu: <><path d="M3 5h14M3 10h14M3 15h14"/></>,
  close: <><path d="M4 4l12 12M16 4L4 16"/></>,
  chevron: <><path d="M5 8l5 5 5-5"/></>,
  plus: <><path d="M10 4v12M4 10h12"/></>,
  minus: <><path d="M4 10h12"/></>,
  search: <><circle cx="9" cy="9" r="5"/><path d="M13 13l4 4"/></>,
  info: <><circle cx="10" cy="10" r="7"/><path d="M10 9v5M10 6.5v.5"/></>,
  hand: <><path d="M6 9V5a1.5 1.5 0 013 0v4M9 9V4a1.5 1.5 0 013 0v5M12 9V5.5a1.5 1.5 0 013 0V12a6 6 0 01-6 6H8a4 4 0 01-4-4v-4a1.5 1.5 0 013 0"/></>,
  orders: <><path d="M4 5h12M4 10h12M4 15h8"/></>,
  log: <><path d="M5 3h10v14H5z"/><path d="M8 7h4M8 10h4M8 13h3"/></>,
  map: <><path d="M3 5l5-2 4 2 5-2v12l-5 2-4-2-5 2z"/><path d="M8 3v12M12 5v12"/></>,
  check: <><path d="M4 10l4 4 8-9"/></>,
  back: <><path d="M12 4l-6 6 6 6"/></>,
  forward: <><path d="M8 4l6 6-6 6"/></>,
};

export const Icon = ({name, size = 18, className}: {name: IconName; size?: number; className?: string}) => (
  <svg
    aria-hidden="true"
    focusable="false"
    width={size}
    height={size}
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.6}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    {PATHS[name]}
  </svg>
);
