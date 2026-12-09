/**
 * The standee layer must rebuild for every field that changes a counter's
 * face, and must not rebuild when nothing visible changed.
 */
import {unitsSignature} from "./unitsSignature";
import type {Unit} from "../../types";

const unit = (over: Partial<Unit> = {}): Unit => ({
  id: "u1",
  kind: "army",
  owner: "GE",
  steps: 2,
  space: "berlin",
  naval: false,
  ...over,
});

describe("unitsSignature", () => {
  test("the same units in a different order produce the same signature", () => {
    const a = unitsSignature([unit({id: "u1"}), unit({id: "u2", space: "paris"})]);
    const b = unitsSignature([unit({id: "u2", space: "paris"}), unit({id: "u1"})]);
    expect(a).toBe(b);
  });

  test("a kind change rebuilds the layer", () => {
    // Same id, same space, same steps: only the printed counter differs.
    expect(unitsSignature([unit()]))
      .not.toBe(unitsSignature([unit({kind: "squadron", naval: true})]));
  });

  test("an owner change rebuilds the layer", () => {
    expect(unitsSignature([unit()])).not.toBe(unitsSignature([unit({owner: "FR"})]));
  });

  test("a step loss rebuilds the layer", () => {
    expect(unitsSignature([unit()])).not.toBe(unitsSignature([unit({steps: 1})]));
  });

  test("a move rebuilds the layer", () => {
    expect(unitsSignature([unit()])).not.toBe(unitsSignature([unit({space: "paris"})]));
  });

  test("the sea/land flag is part of the signature too", () => {
    expect(unitsSignature([unit()])).not.toBe(unitsSignature([unit({naval: true})]));
  });

  test("the UK army family changes the printed face and rebuilds the layer", () => {
    const british = unit({owner: "UK"});
    const indian = unit({owner: "UK", flags: {indian: true}});
    const cw = unit({owner: "UK", flags: {cw: true}});
    const first = unit({owner: "UK", flags: {firstArmy: true}});
    expect(unitsSignature([british])).not.toBe(unitsSignature([indian]));
    expect(unitsSignature([british])).not.toBe(unitsSignature([cw]));
    expect(unitsSignature([british])).not.toBe(unitsSignature([first]));
  });

  test("the Ottoman Turkish/Arab face is part of the signature", () => {
    const turkish = unit({owner: "OT"});
    const arab = unit({owner: "OT", flags: {arab: true}});
    expect(unitsSignature([turkish])).not.toBe(unitsSignature([arab]));
  });

  test("a unit in no space keeps its own sentinel", () => {
    expect(unitsSignature([unit({space: null})])).toContain("u1:-:");
    expect(unitsSignature([unit({space: null})])).not.toBe(unitsSignature([unit()]));
  });

  test("an empty layer is the empty signature", () => {
    expect(unitsSignature([])).toBe("");
  });
});
