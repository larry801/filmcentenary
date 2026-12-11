import {Country, Troop} from "../constant/general";

export type FlowKind =
  | "march"
  | "move"
  | "dispatch"
  | "tieJun"
  | "heYi"
  | "letter"
  | "deploy"
  | "recruit"
  | "generalMove"
  | "generalDeploy"
  | "loseCity"
  | "loseProvince"
  | "placeTroop";

export interface FlowState {
  kind: FlowKind;
  step: string;
  troop?: Troop;
  units?: number[];
  generals?: string[];
  card?: string;
  city?: string;
  province?: string;
  place?: string;
  country?: Country;
  first?: string;
}

export const flowTitle = (flow: FlowState): string => {
  switch (flow.kind) {
    case "march": return "进军";
    case "move": return "移动军团";
    case "dispatch": return "派遣将领";
    case "tieJun": return "贴军";
    case "heYi": return "和议割城";
    case "letter": return "递交国书";
    case "deploy": return "补充部队";
    case "recruit": return "征募部队";
    case "generalMove": return "移动将领";
    case "generalDeploy": return "派遣将领";
    case "loseCity": return "丢失城市";
    case "loseProvince": return "丢失路权";
    case "placeTroop": return "放置部队";
    default: return "操作";
  }
};

export const startMarch = (troop: Troop): FlowState => ({
  kind: "march",
  step: "units",
  troop,
  units: troop.u.map(() => 0),
  generals: [],
});

export const startMove = (troop: Troop): FlowState => ({
  kind: "move",
  step: "units",
  troop,
  units: troop.u.map(() => 0),
  generals: [],
});

export const startDispatch = (card: string): FlowState => ({kind: "dispatch", step: "general", card});
export const startTieJun = (card: string): FlowState => ({kind: "tieJun", step: "city", card});
export const startHeYi = (card: string): FlowState => ({kind: "heYi", step: "city", card});
export const startLetter = (card: string): FlowState => ({kind: "letter", step: "nation", card});
export const startDeploy = (country: Country): FlowState => ({kind: "deploy", step: "city", country});
export const startRecruit = (country: Country): FlowState => ({kind: "recruit", step: "units", country});
export const startGeneralMove = (): FlowState => ({kind: "generalMove", step: "province"});
export const startGeneralDeploy = (country: Country): FlowState => ({kind: "generalDeploy", step: "city", country});
export const startLoseCity = (): FlowState => ({kind: "loseCity", step: "city"});
export const startLoseProvince = (): FlowState => ({kind: "loseProvince", step: "province"});
export const startPlaceTroop = (country: Country): FlowState => ({kind: "placeTroop", step: "province", country});
