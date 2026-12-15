"""Generate the VASSAL map reference catalogue for Virgin Queen.

Usage: python3 scripts/generate-vq-map-reference.py /path/to/Virgin_Queen_4.6.0.vmod

The module's buildFile.xml carries the Europe/world region centres and the
printed home-zone lists.  It does not encode land adjacency; the generated file
is therefore a reference for replacing the reconstructed catalogue, not a
complete runtime map.
"""
import json
import pathlib
import sys
import xml.etree.ElementTree as ET
import zipfile

HOME_ZONES = ["England", "Scotland", "France", "Bayonne", "Netherlands", "Germany"]
OUTPUT = pathlib.Path(__file__).resolve().parent.parent / "src/virginQueen/data/official-map.ts"


def local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1].rsplit(".", 1)[-1]


def main() -> None:
    source = pathlib.Path(sys.argv[1])
    with zipfile.ZipFile(source) as archive:
        build = ET.fromstring(archive.read("buildFile.xml"))
    grids = [element for element in build.iter() if local_name(element.tag) == "RegionGrid"]
    regions = [
        (region.get("name"), int(region.get("originx")), int(region.get("originy")))
        for region in grids[0]
        if local_name(region.tag) == "Region"
    ]
    zones: dict[str, list[str]] = {}
    for element in build.iter():
        if local_name(element.tag) != "Zone" or not element.get("path") or element.get("name") not in HOME_ZONES:
            continue
        names = [region.get("name") for region in element.iter() if local_name(region.tag) == "Region"]
        if names and names[0] != "Resolved this turn" and element.get("name") not in zones:
            zones[element.get("name")] = names
    lines = [
        "/**",
        " * Reference coordinates and home-zone memberships transcribed from the",
        " * Virgin Queen 4.6.0 VASSAL module (buildFile.xml, Europe map).  This file",
        " * is the starting point for replacing the reconstructed map catalogue in",
        " * data/spaces.ts; it is not yet consumed by the runtime.",
        " */",
        "",
        "export interface VqOfficialMapRegion {",
        "    name: string;",
        "    x: number;",
        "    y: number;",
        "}",
        "",
        "export const VQ_MAP_IMAGE_SIZE = {width: 5100, height: 3300} as const;",
        "",
        "export const VQ_MAP_HOME_ZONES: Readonly<Record<string, readonly string[]>> = {",
    ]
    for name in HOME_ZONES:
        lines.append(f"    {json.dumps(name)}: [")
        names = zones.get(name, [])
        for index in range(0, len(names), 6):
            lines.append("        " + ", ".join(json.dumps(entry) for entry in names[index:index + 6]) + ",")
        lines.append("    ],")
    lines += ["};", "", "export const VQ_MAP_REGIONS: readonly VqOfficialMapRegion[] = ["]
    for name, x, y in regions:
        lines.append(f"    {{name: {json.dumps(name)}, x: {x}, y: {y}}},")
    lines += [
        "];",
        "",
        "/** The first 154 entries are the Europe-map spaces; the rest are world settlements. */",
        "export const VQ_MAP_EUROPE_REGION_COUNT = 154;",
        "",
    ]
    OUTPUT.write_text("\n".join(lines))
    print(f"wrote {len(regions)} regions to {OUTPUT}")


if __name__ == "__main__":
    main()
