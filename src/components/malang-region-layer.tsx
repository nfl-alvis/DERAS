"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { GeoJSON as LeafletGeoJSON, Marker, Pane } from "react-leaflet";
import {
  loadMalangBoundaries,
  matchZoneForFeature,
  type GeoFeature,
  type GeoFeatureCollection,
  type KecamatanProperties,
  type KelurahanProperties,
} from "@/lib/malang-boundaries";
import { RISK_COLORS, type ZoneSnapshot } from "@/types/deras";

export type RegionBasemapMode = "dark" | "street" | "satellite";

interface MalangRegionLayerProps {
  zones: ZoneSnapshot[];
  selectedZoneId: string | null;
  basemap: RegionBasemapMode;
  onSelectZone?: (zoneId: string, latlng: { lat: number; lng: number }) => void;
  onClickUnmonitored?: (latlng: { lat: number; lng: number }, properties: KelurahanProperties) => void;
  showLabels?: boolean;
  /** Optional focused unmonitored kelurahan highlighted on tap/search. */
  highlightedAdm4?: string | null;
}

const REGION_PALETTE: Record<
  RegionBasemapMode,
  {
    unmonitoredFill: string;
    unmonitoredOpacity: number;
    unmonitoredHoverOpacity: number;
    unmonitoredBorder: string;
    unmonitoredWeight: number;
    districtCasing: string;
    districtBorder: string;
    monitoredFillOpacity: number;
    selectedFillOpacity: number;
    labelClass: string;
  }
> = {
  dark: {
    unmonitoredFill: "#1a252b",
    unmonitoredOpacity: 0.34,
    unmonitoredHoverOpacity: 0.5,
    unmonitoredBorder: "rgba(186, 212, 224, 0.48)",
    unmonitoredWeight: 1.25,
    districtCasing: "rgba(7, 11, 14, 0.85)",
    districtBorder: "rgba(241, 245, 249, 0.86)",
    monitoredFillOpacity: 0.32,
    selectedFillOpacity: 0.46,
    labelClass: "deras-region-label deras-region-label--dark",
  },
  street: {
    unmonitoredFill: "#334155",
    unmonitoredOpacity: 0.05,
    unmonitoredHoverOpacity: 0.14,
    unmonitoredBorder: "rgba(15, 23, 42, 0.42)",
    unmonitoredWeight: 1.25,
    districtCasing: "rgba(255, 255, 255, 0.8)",
    districtBorder: "rgba(15, 23, 42, 0.82)",
    monitoredFillOpacity: 0.28,
    selectedFillOpacity: 0.42,
    labelClass: "deras-region-label deras-region-label--light",
  },
  satellite: {
    unmonitoredFill: "#0b1012",
    unmonitoredOpacity: 0.18,
    unmonitoredHoverOpacity: 0.32,
    unmonitoredBorder: "rgba(255, 255, 255, 0.56)",
    unmonitoredWeight: 1.3,
    districtCasing: "rgba(9, 13, 16, 0.9)",
    districtBorder: "rgba(255, 255, 255, 0.94)",
    monitoredFillOpacity: 0.34,
    selectedFillOpacity: 0.48,
    labelClass: "deras-region-label deras-region-label--dark",
  },
};

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const regionLabelIconCache = new Map<string, L.DivIcon>();

/**
 * Renders real Kota Malang administrative polygons (57 kelurahan + 5 kecamatan borders)
 * with high-contrast boundaries and zero browser SVG focus rectangles on tap/click.
 */
export function MalangRegionLayer({
  zones,
  selectedZoneId,
  basemap,
  onSelectZone,
  onClickUnmonitored,
  showLabels = true,
  highlightedAdm4 = null,
}: MalangRegionLayerProps) {
  const [data, setData] = useState<{
    kelurahan: GeoFeatureCollection<KelurahanProperties>;
    kecamatan: GeoFeatureCollection<KecamatanProperties>;
  } | null>(null);

  useEffect(() => {
    let active = true;
    void loadMalangBoundaries().then((loaded) => {
      if (active && loaded) setData(loaded);
    });
    return () => {
      active = false;
    };
  }, []);

  const palette = REGION_PALETTE[basemap];
  const kelGeoRef = useRef<L.GeoJSON | null>(null);
  const zonesRef = useRef(zones);
  const selectedRef = useRef(selectedZoneId);
  const highlightedRef = useRef(highlightedAdm4);
  const callbacksRef = useRef({ onSelectZone, onClickUnmonitored });

  useEffect(() => {
    zonesRef.current = zones;
    selectedRef.current = selectedZoneId;
    highlightedRef.current = highlightedAdm4;
    callbacksRef.current = { onSelectZone, onClickUnmonitored };
  }, [highlightedAdm4, onClickUnmonitored, onSelectZone, selectedZoneId, zones]);

  const zoneSignature = useMemo(
    () => zones.map((z) => `${z.id}:${z.name}:${z.adm4_code}:${z.status}:${z.risk_score}`).join("|"),
    [zones],
  );

  // Restyle existing polygon layers in place without remounting all 57 SVG paths.
  useEffect(() => {
    const layerGroup = kelGeoRef.current;
    if (!layerGroup) return;
    const currentZones = zonesRef.current;
    layerGroup.eachLayer((layer) => {
      const pathLayer = layer as L.Path & { feature?: GeoFeature<KelurahanProperties> };
      const props = pathLayer.feature?.properties;
      if (!props) return;
      const zone = matchZoneForFeature(props, currentZones);
      if (zone) {
        const isSelected = zone.id === selectedZoneId;
        const color = RISK_COLORS[zone.status];
        const labelStatus =
          zone.status === "siaga" ? "SIAGA" : zone.status === "waspada" ? "WASPADA" : "AMAN";
        pathLayer.setStyle({
          color: isSelected ? "#f8fafc" : color,
          weight: isSelected ? 2.8 : 1.9,
          opacity: isSelected ? 1 : 0.95,
          fillColor: color,
          fillOpacity: isSelected ? palette.selectedFillOpacity : palette.monitoredFillOpacity,
        });
        pathLayer.setTooltipContent(
          `<div class="deras-geo-tip"><strong>${escapeHtml(zone.name)}</strong><span>Kec. ${escapeHtml(props.district)} · ${labelStatus} · Skor ${zone.risk_score}</span></div>`,
        );
      } else {
        const isHighlighted = highlightedAdm4 === props.adm4_code;
        pathLayer.setStyle({
          color: isHighlighted ? "#38bdf8" : palette.unmonitoredBorder,
          weight: isHighlighted ? 2.4 : palette.unmonitoredWeight,
          opacity: isHighlighted ? 1 : 0.92,
          fillColor: isHighlighted ? "#38bdf8" : palette.unmonitoredFill,
          fillOpacity: isHighlighted ? 0.24 : palette.unmonitoredOpacity,
        });
        pathLayer.setTooltipContent(
          `<div class="deras-geo-tip"><strong>${escapeHtml(props.name)}</strong><span>Kec. ${escapeHtml(props.district)} · Belum dipantau aktif</span></div>`,
        );
      }
    });
  }, [highlightedAdm4, palette, selectedZoneId, zoneSignature]);

  const labelMarkers = useMemo(() => {
    if (!data || !showLabels) return [];
    return data.kelurahan.features
      .map((feature) => {
        const matched = matchZoneForFeature(feature.properties, zones);
        if (!matched) return null;
        const selected = matched.id === selectedZoneId;
        const iconKey = `${matched.id}:${matched.name}:${matched.status}:${matched.risk_score}:${basemap}:${selected}`;
        let icon = regionLabelIconCache.get(iconKey);
        if (!icon) {
          icon = L.divIcon({
            className: "deras-region-label-wrap",
            html: `<span class="${palette.labelClass}${selected ? " deras-region-label--selected" : ""}">${escapeHtml(matched.name)} <em style="color:${RISK_COLORS[matched.status]}">${matched.risk_score}</em></span>`,
            iconSize: [120, 22],
            iconAnchor: [60, 11],
          });
          if (regionLabelIconCache.size > 120) regionLabelIconCache.clear();
          regionLabelIconCache.set(iconKey, icon);
        }
        return {
          id: matched.id,
          lat: feature.properties.lat,
          lng: feature.properties.lng,
          icon,
        };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
  }, [basemap, data, palette.labelClass, selectedZoneId, showLabels, zones]);

  if (!data) return null;

  const kelurahanKey = `kel-${basemap}`;
  const kecamatanKey = `kec-${basemap}`;

  return (
    <>
      <Pane name="deras-kelurahan-pane" style={{ zIndex: 310 }}>
        <LeafletGeoJSON
          ref={kelGeoRef}
          key={kelurahanKey}
          data={data.kelurahan as unknown as GeoJSON.GeoJsonObject}
          style={(feature) => {
            const props = feature?.properties as KelurahanProperties | undefined;
            const zone = props ? matchZoneForFeature(props, zonesRef.current) : null;
            if (!zone) {
              const isHighlighted = Boolean(props && highlightedRef.current === props.adm4_code);
              return {
                color: isHighlighted ? "#38bdf8" : palette.unmonitoredBorder,
                weight: isHighlighted ? 2.4 : palette.unmonitoredWeight,
                opacity: isHighlighted ? 1 : 0.92,
                fillColor: isHighlighted ? "#38bdf8" : palette.unmonitoredFill,
                fillOpacity: isHighlighted ? 0.24 : palette.unmonitoredOpacity,
              };
            }
            const isSelected = zone.id === selectedRef.current;
            const color = RISK_COLORS[zone.status];
            return {
              color: isSelected ? "#f8fafc" : color,
              weight: isSelected ? 2.8 : 1.9,
              opacity: isSelected ? 1 : 0.95,
              fillColor: color,
              fillOpacity: isSelected ? palette.selectedFillOpacity : palette.monitoredFillOpacity,
            };
          }}
          onEachFeature={(feature, layer) => {
            const props = (feature as GeoFeature<KelurahanProperties>).properties;
            const pathLayer = layer as L.Path;
            const initialZone = matchZoneForFeature(props, zonesRef.current);

            if (initialZone) {
              const labelStatus =
                initialZone.status === "siaga" ? "SIAGA" : initialZone.status === "waspada" ? "WASPADA" : "AMAN";
              pathLayer.bindTooltip(
                `<div class="deras-geo-tip"><strong>${escapeHtml(initialZone.name)}</strong><span>Kec. ${escapeHtml(props.district)} · ${labelStatus} · Skor ${initialZone.risk_score}</span></div>`,
                { sticky: true, direction: "top", opacity: 0.96, className: "deras-geo-tooltip-wrap" },
              );
            } else {
              pathLayer.bindTooltip(
                `<div class="deras-geo-tip"><strong>${escapeHtml(props.name)}</strong><span>Kec. ${escapeHtml(props.district)} · Belum dipantau aktif</span></div>`,
                { sticky: true, direction: "top", opacity: 0.92, className: "deras-geo-tooltip-wrap" },
              );
            }

            pathLayer.on({
              add: () => {
                const el = pathLayer.getElement();
                if (el) {
                  el.setAttribute("tabindex", "-1");
                  (el as SVGElement).style.outline = "none";
                }
              },
              mouseover: () => {
                const zone = matchZoneForFeature(props, zonesRef.current);
                if (zone) {
                  pathLayer.setStyle({
                    weight: zone.id === selectedRef.current ? 3.2 : 2.6,
                    fillOpacity: Math.min(0.6, palette.selectedFillOpacity + 0.08),
                  });
                } else {
                  pathLayer.setStyle({
                    weight: 1.9,
                    color: palette.districtBorder,
                    fillOpacity: palette.unmonitoredHoverOpacity,
                  });
                }
              },
              mouseout: () => {
                const zone = matchZoneForFeature(props, zonesRef.current);
                if (zone) {
                  const isSelected = zone.id === selectedRef.current;
                  pathLayer.setStyle({
                    weight: isSelected ? 2.8 : 1.9,
                    color: isSelected ? "#f8fafc" : RISK_COLORS[zone.status],
                    fillOpacity: isSelected ? palette.selectedFillOpacity : palette.monitoredFillOpacity,
                  });
                } else {
                  const isHighlighted = highlightedRef.current === props.adm4_code;
                  pathLayer.setStyle({
                    weight: isHighlighted ? 2.4 : palette.unmonitoredWeight,
                    color: isHighlighted ? "#38bdf8" : palette.unmonitoredBorder,
                    fillOpacity: isHighlighted ? 0.24 : palette.unmonitoredOpacity,
                  });
                }
              },
              click: (event) => {
                const el = pathLayer.getElement();
                if (el instanceof SVGElement) el.blur();
                const ll = { lat: event.latlng.lat, lng: event.latlng.lng };
                const zone = matchZoneForFeature(props, zonesRef.current);
                if (zone && callbacksRef.current.onSelectZone) callbacksRef.current.onSelectZone(zone.id, ll);
                else if (callbacksRef.current.onClickUnmonitored) callbacksRef.current.onClickUnmonitored(ll, props);
              },
            });
          }}
        />
      </Pane>

      <Pane name="deras-kecamatan-pane" style={{ zIndex: 340, pointerEvents: "none" }}>
        {/* Dark/light outer casing makes district borders pop cleanly on satellite & dark tiles */}
        <LeafletGeoJSON
          key={`${kecamatanKey}-casing`}
          data={data.kecamatan as unknown as GeoJSON.GeoJsonObject}
          interactive={false}
          style={{
            color: palette.districtCasing,
            weight: 4.4,
            opacity: 0.72,
            fill: false,
          }}
        />
        <LeafletGeoJSON
          key={kecamatanKey}
          data={data.kecamatan as unknown as GeoJSON.GeoJsonObject}
          interactive={false}
          style={{
            color: palette.districtBorder,
            weight: 2.2,
            opacity: 0.96,
            fill: false,
          }}
        />
      </Pane>

      {showLabels ? (
        <Pane name="deras-region-label-pane" style={{ zIndex: 380, pointerEvents: "none" }}>
          {labelMarkers.map((item) => (
            <Marker
              key={`zone-lbl-${item.id}`}
              position={[item.lat, item.lng]}
              interactive={false}
              icon={item.icon}
            />
          ))}
        </Pane>
      ) : null}
    </>
  );
}
