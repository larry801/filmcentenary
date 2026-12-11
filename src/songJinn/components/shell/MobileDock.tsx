import React from "react";
import {SjSheet} from "../../ui/primitives";

export type MobilePanel = "orders" | "info" | "log" | null;

const TITLES: Record<Exclude<MobilePanel, null>, string> = {
  orders: "指令",
  info: "信息",
  log: "记录",
};

export const MobileDock = ({
  panel,
  onChange,
  children,
}: {
  panel: MobilePanel;
  onChange: (panel: MobilePanel) => void;
  children: React.ReactNode;
}) => (
  <SjSheet
    open={panel !== null}
    height="full"
    title={panel === null ? "" : TITLES[panel]}
    onClose={() => onChange(null)}
    testId="sj-mobile-dock"
  >
    {children}
  </SjSheet>
);
