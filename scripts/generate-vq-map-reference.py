"""Generate the VASSAL map reference catalogue for Virgin Queen.

Usage: python3 scripts/generate-vq-map-reference.py /path/to/Virgin_Queen_4.6.0.vmod

The module's buildFile.xml carries the Europe/world region centres and the
printed home-zone lists.  The generated file is the reference used to build
the printed-map additions in data/print-map.ts; the module does not itself
encode land adjacency.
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
    main_regions = [
        (region.get("name"), int(region.get("originx")), int(region.get("originy")))
        for region in grids[0]
        if local_name(region.tag) == "Region"
    ]
    # The module's main region grid omits Augsburg (it exists only in the
    # Germany home-zone grid), so recover any home-zone region absent there.
    known = {name for name, _, _ in main_regions}
    extra_europe = []
    zones: dict[str, list[str]] = {}
    for element in build.iter():
        if local_name(element.tag) != "Zone" or not element.get("path") or element.get("name") not in HOME_ZONES:
            continue
        names = [region.get("name") for region in element.iter() if local_name(region.tag) == "Region"]
        if names and names[0] != "Resolved this turn" and element.get("name") not in zones:
            zones[element.get("name")] = names
            for region in element.iter():
                if local_name(region.tag) == "Region" and region.get("name") not in known:
                    known.add(region.get("name"))
                    extra_europe.append((
                        region.get("name"), int(region.get("originx")), int(region.get("originy")),
                    ))
    regions = main_regions[:154] + extra_europe + main_regions[154:]
    lines = [
        "/**",
        " * Reference coordinates and home-zone memberships transcribed from the",
        " * Virgin Queen 4.6.0 VASSAL module (buildFile.xml, Europe map).  The",
        " * printed-map additions in data/print-map.ts were derived from these",
        " * region centres and the module map image.",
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
        "/** The first 155 entries are the Europe-map spaces; the rest are world settlements. */",
        "export const VQ_MAP_EUROPE_REGION_COUNT = 155;",
        "",
    ]
    OUTPUT.write_text("\n".join(lines))
    print(f"wrote {len(regions)} regions to {OUTPUT}")


if __name__ == "__main__":
    main()
