"use client";

import GigOrder from "@/app/gigs/_components/GigOrder";
import { formatRate } from "@/app/lib/format";
import { formatDistance, haversineKm, LatLng } from "@/app/lib/geo";
import { Avatar, Button } from "@radix-ui/themes";
import cn from "classnames";
import { useState } from "react";
import { FaLocationDot, FaMapLocationDot } from "react-icons/fa6";
import { ExploreGig } from "./types";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

interface Props {
  gigs: ExploreGig[];
  userLocation: LatLng | null;
  selectedId: string | null;
  onOpenDetail: (gig: ExploreGig) => void;
  onShowOnMap: (id: string) => void;
  onReset: () => void;
}

const GigList = ({
  gigs,
  userLocation,
  selectedId,
  onOpenDetail,
  onShowOnMap,
  onReset,
}: Props) => {
  const [now] = useState(() => Date.now());

  if (gigs.length === 0)
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl bg-softer px-6 py-16 text-center">
        <FaMapLocationDot size={36} className="text-mute" />
        <p className="font-medium">No pros match your search</p>
        <p className="text-sm text-body">
          Try a different keyword or clear some filters.
        </p>
        <Button variant="solid" onClick={onReset}>
          Clear all filters
        </Button>
      </div>
    );

  return (
    <div className="flex flex-col gap-3">
      {gigs.map((gig) => {
        const distanceKm =
          userLocation && gig.latitude != null && gig.longitude != null
            ? haversineKm(userLocation, {
                lat: gig.latitude,
                lng: gig.longitude,
              })
            : null;
        const isNew = now - new Date(gig.created_at).getTime() < WEEK_MS;

        return (
          <article
            key={gig.id}
            className={cn(
              "relative rounded-2xl bg-softer p-4 transition hover:bg-soft",
              gig.id === selectedId && "ring-2 ring-ink"
            )}
          >
            <div className="flex items-start gap-3">
              <Avatar
                size="4"
                radius="full"
                src={gig.user.image ?? undefined}
                fallback={(gig.user.name ?? gig.title)[0]}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenDetail(gig)}
                    className="truncate text-left font-medium hover:underline after:absolute after:inset-0"
                  >
                    {gig.title}
                  </button>
                  <span className="shrink-0 font-bold">
                    {formatRate(gig.rate, gig.job_type)}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-sm text-body">
                  {gig.user.name ?? "Ustad"} · {gig.profession.title}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-body">
                  {isNew && (
                    <span className="rounded-full bg-canvas px-2 py-0.5 font-medium text-ink">
                      New
                    </span>
                  )}
                  {distanceKm != null && (
                    <span className="flex items-center gap-1 font-medium text-ink">
                      <FaLocationDot size={11} />
                      {formatDistance(distanceKm)} away
                    </span>
                  )}
                  <span>Covers {gig.range} km</span>
                </div>
              </div>
            </div>

            <div className="relative z-10 mt-3 flex items-center gap-2">
              <GigOrder gigId={gig.id} ownerId={gig.userId} subtle />
              {gig.latitude != null && (
                <button
                  type="button"
                  onClick={() => onShowOnMap(gig.id)}
                  className="pill pill-sm transition hover:bg-pressed"
                >
                  <FaMapLocationDot size={14} />
                  Show on map
                </button>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
};

export default GigList;
