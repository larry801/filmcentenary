/* eslint-disable react/jsx-handler-names */
import React, {useState} from "react";
import {CustomProjection} from "@visx/geo";
import {geoMercator} from "@visx/vendor/d3-geo";
import {Zoom} from "@visx/zoom";
import {MapData} from "../constant/map";
import {Text} from "@visx/text";
import {ParentSize} from "@visx/responsive";
import {getRegionById} from "../constant/regions";
import {RegionID, SongJinnGame, TerrainType} from "../constant/general";
import {
  centroid,
  getJinnTroopByPlace,
  getSimpleTroopText,
  getSongTroopByPlace,
  getTroopText,
  placeToStr,
} from "../util";

export type GeoCustomProps = {
  G: SongJinnGame;
  width: number;
  height: number;
  selected?: RegionID | null;
  onSelectRegion?: (region: RegionID) => void;
  /** Region id -> target kind ("march", "move", "siege", ...). */
  targets?: Partial<Record<RegionID, string>>;
};

interface FeatureShape {
  type: "Feature";
  id: number;
  geometry: {coordinates: [number, number][][]; type: "Polygon"};
  properties: {name: string};
}

const world = MapData as {
  type: "FeatureCollection";
  features: FeatureShape[];
};

const TERRAIN_FILL: Record<string, string> = {
  [TerrainType.FLATLAND]: "var(--sj-art-flat)",
  [TerrainType.HILLS]: "var(--sj-art-hills)",
  [TerrainType.MOUNTAINS]: "var(--sj-art-mountain)",
  [TerrainType.SWAMP]: "var(--sj-art-swamp)",
  [TerrainType.RAMPART]: "var(--sj-art-rampart)",
};

const MARCH_SONG = "var(--sj-art-song-march)";
const MARCH_JINN = "var(--sj-art-jin-march)";

export function GeoMap({
  width,
  height,
  G,
  selected = null,
  onSelectRegion,
  targets,
}: GeoCustomProps) {
  const [detail, setDetail] = useState(false);
  const initialScale = 2000;
  const moveStep = 50;

  return width < 10 ? null : (
    <div className="sj-map" data-testid="sj-map">
      <Zoom<SVGSVGElement>
        width={width}
        height={height}
        scaleXMin={1400}
        scaleXMax={7000}
        scaleYMin={1400}
        scaleYMax={7000}
        initialTransformMatrix={{
          scaleX: initialScale,
          scaleY: initialScale,
          translateX: -3850,
          translateY: 1500,
          skewX: 0,
          skewY: 0,
        }}
      >
        {(zoom) => (
          <>
            <svg width={width} height={height} className="sj-map-surface">
              <rect x={0} y={0} width={width} height={height} fill="var(--sj-panel)" />
              <CustomProjection<FeatureShape>
                key="project-song-jinn"
                projection={geoMercator}
                data={world.features}
                scale={zoom.transformMatrix.scaleX}
                translate={[zoom.transformMatrix.translateX, zoom.transformMatrix.translateY]}
              >
                {(customProjection) => (
                  <g key="g-projection">
                    {customProjection.features.map(({feature, path}, i) => {
                      const projection = geoMercator();
                      const regionCenter = centroid(feature.geometry.coordinates);
                      const projected = projection
                        .scale(zoom.transformMatrix.scaleX)
                        .translate([zoom.transformMatrix.translateX, zoom.transformMatrix.translateY])
                        (regionCenter);
                      const region = getRegionById(feature.id - 1);
                      if (region === undefined || region === null) return null;

                      let songTroop = getSongTroopByPlace(G, region.id);
                      if (songTroop === null && region.city !== null) {
                        songTroop = getSongTroopByPlace(G, region.city);
                      }
                      let jinnTroop = getJinnTroopByPlace(G, region.id);
                      if (jinnTroop === null && region.city !== null) {
                        jinnTroop = getJinnTroopByPlace(G, region.city);
                      }

                      let stroke = "var(--sj-panel)";
                      if (jinnTroop === null && songTroop !== null) stroke = MARCH_SONG;
                      if (songTroop === null && jinnTroop !== null) stroke = MARCH_JINN;

                      return (
                        <g key={`map-div-${i}`}>
                          <path
                            className="sj-region-path"
                            d={path || ""}
                            fill={TERRAIN_FILL[region.terrain] ?? "var(--sj-art-flat)"}
                            stroke={stroke}
                            strokeOpacity={stroke === MARCH_SONG || stroke === MARCH_JINN ? 0.5 : 0.2}
                            fillOpacity={0.4}
                            strokeWidth={stroke === MARCH_SONG || stroke === MARCH_JINN ? 5 : 3}
                            data-region={region.id}
                            data-selected={selected === region.id ? "true" : "false"}
                            data-target={targets?.[region.id]}
                            data-combat={G.combat.ongoing && (G.combat.region === region.id ||
                              (G.combat.city !== null && G.combat.city === region.city)) ? "true" : undefined}
                            onClick={(event) => {
                              event.stopPropagation();
                              onSelectRegion?.(region.id);
                            }}
                          >
                            <title>{region.name}</title>
                          </path>
                          {projected !== null && (
                            <Text
                              className="sj-map-label"
                              x={projected[0]}
                              y={projected[1]}
                              fontSize={8}
                              textAnchor="middle"
                              width={8}
                            >
                              {region.city !== null ? `${region.city}${placeToStr(region.id)}` : region.name}
                            </Text>
                          )}
                          {projected !== null && songTroop !== null && (
                            <Text
                              className="sj-map-troop-label"
                              x={projected[0]}
                              y={projected[1]}
                              dy={10}
                              fill="var(--sj-song-ink)"
                              fontSize={9}
                              textAnchor="middle"
                              width={8}
                            >
                              {detail ? getTroopText(G, songTroop) : getSimpleTroopText(G, songTroop)}
                            </Text>
                          )}
                          {projected !== null && jinnTroop !== null && (
                            <Text
                              className="sj-map-troop-label"
                              x={projected[0]}
                              y={projected[1]}
                              dy={songTroop !== null ? 24 : 10}
                              fill="var(--sj-jin)"
                              fontSize={9}
                              textAnchor="middle"
                              width={8}
                            >
                              {detail ? getTroopText(G, jinnTroop) : getSimpleTroopText(G, jinnTroop)}
                            </Text>
                          )}
                        </g>
                      );
                    })}
                  </g>
                )}
              </CustomProjection>
            </svg>

            <div className="sj-map-controls">
              <div className="sj-map-pad">
                <button
                  type="button"
                  className="sj-map-btn"
                  data-cell="up"
                  aria-label="上移地图"
                  onClick={() => zoom.setTranslate({
                    translateX: zoom.transformMatrix.translateX,
                    translateY: zoom.transformMatrix.translateY + moveStep,
                  })}
                >↑</button>
                <button
                  type="button"
                  className="sj-map-btn"
                  data-cell="left"
                  aria-label="左移地图"
                  onClick={() => zoom.setTranslate({
                    translateX: zoom.transformMatrix.translateX + moveStep,
                    translateY: zoom.transformMatrix.translateY,
                  })}
                >←</button>
                <button
                  type="button"
                  className="sj-map-btn"
                  data-cell="right"
                  aria-label="右移地图"
                  onClick={() => zoom.setTranslate({
                    translateX: zoom.transformMatrix.translateX - moveStep,
                    translateY: zoom.transformMatrix.translateY,
                  })}
                >→</button>
                <button
                  type="button"
                  className="sj-map-btn"
                  data-cell="down"
                  aria-label="下移地图"
                  onClick={() => zoom.setTranslate({
                    translateX: zoom.transformMatrix.translateX,
                    translateY: zoom.transformMatrix.translateY - moveStep,
                  })}
                >↓</button>
              </div>
              <button type="button" className="sj-map-btn" aria-label="放大" onClick={() => zoom.scale({scaleX: 1.2, scaleY: 1.2})}>+</button>
              <button type="button" className="sj-map-btn" aria-label="缩小" onClick={() => zoom.scale({scaleX: 0.8, scaleY: 0.8})}>−</button>
              <button type="button" className="sj-map-btn" onClick={() => setDetail(!detail)}>
                {detail ? "简化" : "详细"}
              </button>
            </div>
          </>
        )}
      </Zoom>
    </div>
  );
}

export default GeoMap;

export const GeoMapPanel = ({
  G,
  height,
  selected,
  onSelectRegion,
  targets,
}: Omit<GeoCustomProps, "width" | "height"> & {height?: number}) => (
  <ParentSize>
    {(parent) => (
      <GeoMap
        G={G}
        height={height ?? parent.height}
        width={parent.width}
        selected={selected}
        onSelectRegion={onSelectRegion}
        targets={targets}
      />
    )}
  </ParentSize>
);
