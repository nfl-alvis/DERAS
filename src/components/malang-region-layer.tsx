"use client";

import { useEffect, useMemo, useState } from "react";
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
  onClickUnmonitored?: (latlng: { lat: number; lng: number }) => void;
  showLabels?: boolean;
}

const REGION_PALETTE: Record<
  RegionBasemapMode,
  {
    unmonitoredFill: string;
    unmonitoredOpacity: number;
    unmonitoredHoverOpacity: number;
    unmonitoredBorder: string;
    districtBorder: string;
    monitoredFillOpacity: number;
    selectedFillOpacity: number;
    labelClass: string;
  }
> = {
  dark: {
    unmonitoredFill: "#1a252b",
    unmonitoredOpacity: 0.36,
    unmonitoredHoverOpacity: 0.52,
    unmonitoredBorder: "rgba(148, 179, 191, 0.34)",
    districtBorder: "rgba(226, 236, 240, 0.62)",
    monitoredFillOpacity: 0.28,
    selectedFillOpacity: 0.44,
    labelClass: "deras-region-label deras-region-label--dark",
  },
  street: {
    unmonitoredFill: "#334155",
    unmonitoredOpacity: 0.05,
    unmonitoredHoverOpacity: 0.14,
    unmonitoredBorder: "rgba(15, 23, 42, 0.26)",
    districtBorder: "rgba(15, 23, 42, 0.52)",
    monitoredFillOpacity: 0.24,
    selectedFillOpacity: 0.38,
    labelClass: "deras-region-label deras-region-label--light",
  },
  satellite: {
    unmonitoredFill: "#0b1012",
    unmonitoredOpacity: 0.14,
    unmonitoredHoverOpacity: 0.28,
    unmonitoredBorder: "rgba(255, 255, 255, 0.32)",
    districtBorder: "rgba(255, 255, 255, 0.72)",
    monitoredFillOpacity: 0.30,
    selectedFillOpacity: 0.46,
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

/**
 * Renders real Kota Malang administrative polygons (57 kelurahan + 5 kecamatan borders)
 * as an interactive choropleth map layer matching live DERAS zone statuses.
 */
export function MalangRegionLayer({
  zones,
  selectedZoneId,
  basemap,
  onSelectZone,
  onClickUnmonitored,
  showLabels = true,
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

  const zoneSignature = useMemo(
    () => zones.map((z) => `${z.id}:${z.adm4_code}:${z.status}:${z.risk_score}`).join("|"),
    [zones],
  );

  const labelMarkers = useMemo(() => {
    if (!data || !showLabels) return [];
    return data.kelurahan.features
      .map((feature) => {
        const matched = matchZoneForFeature(feature.properties, zones);
        if (!matched) return null;
        return {
          id: matched.id,
          name: matched.name,
          status: matched.status,
          score: matched.risk_score,
          lat: feature.properties.lat,
          lng: feature.properties.lng,
          selected: matched.id === selectedZoneId,
        };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
  }, [data, selectedZoneId, showLabels, zones]);

  if (!data) return null;

  const kelurahanKey = `kel-${basemap}-${selectedZoneId ?? "none"}-${zoneSignature}`;
  const kecamatanKey = `kec-${basemap}`;

  return (
    <>
      <Pane name="deras-kelurahan-pane" style={{ zIndex: 310 }}>
        <LeafletGeoJSON
          key={kelurahanKey}
          data={data.kelurahan as unknown as GeoJSON.GeoJsonObject}
          style={(feature) => {
            const props = feature?.properties as KelurahanProperties | undefined;
            const zone = props ? matchZoneForFeature(props, zones) : null;
            if (!zone) {
              return {
                color: palette.unmonitoredBorder,
                weight: 1,
                opacity: 0.9,
                fillColor: palette.unmonitoredFill,
                fillOpacity: palette.unmonitoredOpacity,
              };
            }
            const isSelected = zone.id === selectedZoneId;
            const color = RISK_COLORS[zone.status];
            return {
              color: isSelected ? "#f8fafc" : color,
              weight: isSelected ? 2.6 : 1.7,
              opacity: isSelected ? 1 : 0.92,
              fillColor: color,
              fillOpacity: isSelected ? palette.selectedFillOpacity : palette.monitoredFillOpacity,
            };
          }}
          onEachFeature={(feature, layer) => {
            const props = (feature as GeoFeature<KelurahanProperties>).properties;
            const zone = matchZoneForFeature(props, zones);
            const pathLayer = layer as L.Path;

            if (zone) {
              const labelStatus =
                zone.status === "siaga" ? "SIAGA" : zone.status === "waspada" ? "WASPADA" : "AMAN";
              pathLayer.bindTooltip(
                `<div class="deras-geo-tip"><strong>${escapeHtml(zone.name)}</strong><span>Kec. ${escapeHtml(props.district)} · ${labelStatus} · Skor ${zone.risk_score}</span></div>`,
                { sticky: true, direction: "top", opacity: 0.96, className: "deras-geo-tooltip-wrap" },
              );
            } else {
              pathLayer.bindTooltip(
                `<div class="deras-geo-tip"><strong>${escapeHtml(props.name)}</strong><span>Kec. ${escapeHtml(props.district)} · Belum dipantau aktif</span></div>`,
                { sticky: true, direction: "top", opacity: 0.92, className: "deras-geo-tooltip-wrap" },
              );
            }

            pathLayer.on({
              mouseover: () => {
                if (zone) {
                  pathLayer.setStyle({
                    weight: zone.id === selectedZoneId ? 3 : 2.4,
                    fillOpacity: Math.min(0.58, palette.selectedFillOpacity + 0.08),
                  });
                } else {
                  pathLayer.setStyle({
                    weight: 1.5,
                    color: palette.districtBorder,
                    fillOpacity: palette.unmonitoredHoverOpacity,
                  });
                }
              },
              mouseout: () => {
                if (zone) {
                  const isSelected = zone.id === selectedZoneId;
                  pathLayer.setStyle({
                    weight: isSelected ? 2.6 : 1.7,
                    color: isSelected ? "#f8fafc" : RISK_COLORS[zone.status],
                    fillOpacity: isSelected ? palette.selectedFillOpacity : palette.monitoredFillOpacity,
                  });
                } else {
                  pathLayer.setStyle({
                    weight: 1,
                    color: palette.unmonitoredBorder,
                    fillOpacity: palette.unmonitoredOpacity,
                  });
                }
              },
              click: (event) => {
                const ll = { lat: event.latlng.lat, lng: event.latlng.lng };
                if (zone && onSelectZone) onSelectZone(zone.id, ll);
                else if (onClickUnmonitored) onClickUnmonitored(ll);
              },
            });
          }}
        />
      </Pane>

      <Pane name="deras-kecamatan-pane" style={{ zIndex: 340, pointerEvents: "none" }}>
        <LeafletGeoJSON
          key={kecamatanKey}
          data={data.kecamatan as unknown as GeoJSON.GeoJsonObject}
          interactive={false}
          style={{
            color: palette.districtBorder,
            weight: 1.9,
            opacity: 0.86,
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
              icon={L.divIcon({
                className: "deras-region-label-wrap",
                html: `<span class="${palette.labelClass}${item.selected ? " deras-region-label--selected" : ""}">${escapeHtml(item.name)} <em style="color:${RISK_COLORS[item.status]}">${item.score}</em></span>`,
                iconSize: [120, 22],
                iconAnchor: [60, 11],
              })}
            />
          ))}
        </Pane>
      ) : null}
    </>
  );
}
