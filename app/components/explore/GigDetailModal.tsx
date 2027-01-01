"use client";

import ChatButton from "@/app/gigs/[id]/ChatButton";
import GigLocationMap from "@/app/gigs/[id]/GigLocationMapLazy";
import GigOrder from "@/app/gigs/_components/GigOrder";
import { formatRate, JOB_TYPE_LABEL } from "@/app/lib/format";
import { formatDistance, haversineKm, LatLng } from "@/app/lib/geo";
import { Avatar, Dialog } from "@radix-ui/themes";
import { useSession } from "next-auth/react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import { FaArrowRight, FaLocationDot, FaXmark } from "react-icons/fa6";
import { ExploreGig } from "./types";

interface Props {
  gig: ExploreGig | null;
  userLocation: LatLng | null;
  onClose: () => void;
}

const GigDetailModal = ({ gig, userLocation, onClose }: Props) => {
  const { data: session } = useSession();
  const isOwnGig = !!gig && session?.user.id === gig.userId;
  const distanceKm =
    gig && userLocation && gig.latitude != null && gig.longitude != null
      ? haversineKm(userLocation, { lat: gig.latitude, lng: gig.longitude })
      : null;

  return (
    <Dialog.Root open={!!gig} onOpenChange={(open) => !open && onClose()}>
      {gig && (
        <Dialog.Content style={{ maxWidth: 580 }} aria-describedby={undefined}>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <Avatar
                size="4"
                radius="full"
                src={gig.user.image ?? undefined}
                fallback={(gig.user.name ?? gig.title)[0]}
              />
              <div>
                <p className="font-medium leading-tight">
                  {gig.user.name ?? "Ustad"}
                </p>
                <p className="text-sm text-body">{gig.profession.title}</p>
              </div>
            </div>
            <Dialog.Close>
              <button
                type="button"
                aria-label="Close"
                className="icon-button"
              >
                <FaXmark size={16} />
              </button>
            </Dialog.Close>
          </div>

          <Dialog.Title mt="4" mb="1" className="">
            {gig.title}
          </Dialog.Title>

          <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-display-md font-bold">
              {formatRate(gig.rate, gig.job_type)}
            </span>
            <span className="rounded-full bg-soft px-3 py-1 text-xs font-medium">
              {JOB_TYPE_LABEL[gig.job_type]}
            </span>
            <span className="rounded-full bg-soft px-3 py-1 text-xs font-medium">
              Covers {gig.range} km
            </span>
            {distanceKm != null && (
              <span className="flex items-center gap-1 rounded-full bg-soft px-3 py-1 text-xs font-medium">
                <FaLocationDot size={10} />
                {formatDistance(distanceKm)} away
              </span>
            )}
          </div>

          <div className="prose prose-sm max-h-48 max-w-none overflow-y-auto rounded-2xl bg-softer p-4">
            <ReactMarkdown>{gig.description}</ReactMarkdown>
          </div>

          {gig.latitude != null && gig.longitude != null && (
            <div className="mt-3">
              <p className="mb-2 flex items-center gap-1.5 text-sm font-medium">
                <FaLocationDot size={12} />
                Service area
                {gig.address && (
                  <span className="truncate font-normal text-body">
                    · {gig.address}
                  </span>
                )}
              </p>
              <GigLocationMap
                lat={gig.latitude}
                lng={gig.longitude}
                rangeKm={gig.range}
              />
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-2 ">
            {isOwnGig ? (
              <Link
                href={`/gigs/edit/${gig.id}`}
                className="pill pill-black"
              >
                Edit your gig
              </Link>
            ) : (
              <>
                <GigOrder gigId={gig.id} ownerId={gig.userId} />
                <ChatButton receiverId={gig.userId} />
              </>
            )}
            <Link
              href={`/gigs/${gig.id}`}
              className="pill pill-sm ml-auto transition hover:bg-soft"
            >
              Full page <FaArrowRight size={12} />
            </Link>
          </div>
        </Dialog.Content>
      )}
    </Dialog.Root>
  );
};

export default GigDetailModal;
