/**
 * The sheet's stand-in while its scan decodes: the printed paper, a hairline
 * frame and the module's title.  Like a standee's drawn face and a display's
 * paper-and-name, it keeps the table from opening on an untextured white slab.
 */
export interface SheetStandInColours {
  paper: string;
  ink: string;
}

/** Stand-in texture width in pixels; the sheet's own aspect follows from it. */
export const SHEET_STANDIN_WIDTH = 512;

export const paintSheetStandIn = (
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  colours: SheetStandInColours,
  title: string,
): void => {
  context.clearRect(0, 0, width, height);
  context.fillStyle = colours.paper;
  context.fillRect(0, 0, width, height);
  // The printed sheet's trim, drawn thin so the paper still reads as paper.
  const inset = Math.max(4, Math.round(width * 0.014));
  context.strokeStyle = colours.ink;
  context.lineWidth = Math.max(1, Math.round(width * 0.0025));
  context.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
  context.fillStyle = colours.ink;
  context.font = `600 ${Math.round(width * 0.052)}px Georgia, serif`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(title, width / 2, height / 2);
};
