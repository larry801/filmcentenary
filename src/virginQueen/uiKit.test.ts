import fs from "fs";
import path from "path";

/**
 * Guards the VQ board's "no component library" rule.
 *
 * The board was migrated from MUI to the native kit in `src/virginQueen/ui`;
 * these two scans keep a stray import or an MUI-only class hook from creeping
 * back in, and keep the phone-first stylesheet free of the gradients and the
 * pulsing banner the redesign removed.
 */

const root = path.join(__dirname);
const files: string[] = [];
const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(tsx?|css)$/.test(entry.name) && !entry.name.endsWith(".test.tsx") && !entry.name.endsWith(".test.ts")) files.push(full);
    }
};
walk(root);

const relative = (file: string): string => path.relative(root, file);

describe("Virgin Queen UI kit", () => {
    it("imports nothing from MUI", () => {
        const offenders = files
            .filter((file) => /\.(tsx?)$/.test(file) && !/uiKit\.test\.ts$/.test(file))
            .filter((file) => /from\s+"@mui\//.test(fs.readFileSync(file, "utf8")))
            .map(relative);
        expect(offenders).toEqual([]);
    });

    it("keeps no MUI class hooks in the stylesheets", () => {
        const offenders = files
            .filter((file) => file.endsWith(".css"))
            .filter((file) => /\.Mui[A-Z]/.test(fs.readFileSync(file, "utf8")))
            .map(relative);
        expect(offenders).toEqual([]);
    });

    it("keeps the phone-first stylesheet flat and still", () => {
        const css = fs.readFileSync(path.join(root, "components", "virgin-queen.css"), "utf8");
        expect(css).not.toMatch(/radial-gradient|linear-gradient/);
        expect(css).not.toMatch(/animation\s*:/);
    });
});
