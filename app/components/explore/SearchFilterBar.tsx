"use client";

import { JOB_TYPE_LABEL } from "@/app/lib/format";
import { Profession } from "@/prisma/models";
import { Button, Dialog, RadioGroup } from "@radix-ui/themes";
import cn from "classnames";
import {
  FaLocationCrosshairs,
  FaMagnifyingGlass,
  FaSliders,
  FaXmark,
} from "react-icons/fa6";
import ProfessionIcon from "./ProfessionIcon";
import { GigFilters } from "./types";

interface Props {
  filters: GigFilters;
  professions: Profession[];
  hasLocation: boolean;
  onChange: (patch: Partial<GigFilters>) => void;
  onNearMe: () => void;
}

const Chip = ({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) => (
  <button
    type="button"
    aria-pressed={active}
    onClick={onClick}
    className={cn("pill pill-sm gap-1.5!", active ? "pill-black" : "pill-gray")}
  >
    {children}
  </button>
);

const SearchFilterBar = ({
  filters,
  professions,
  hasLocation,
  onChange,
  onNearMe,
}: Props) => {
  const activeCount =
    (filters.jobType ? 1 : 0) +
    (filters.maxRate ? 1 : 0) +
    (filters.sort !== "recommended" ? 1 : 0);

  return (
    <div className="flex shrink-0 flex-col gap-3">
      <h1 className="mb-0! sm:text-display-lg!">Find an ustad near you</h1>

      <div className="flex items-center gap-2">
        <div className="flex h-13 min-w-0 flex-1 items-center gap-3 rounded-lg bg-softer px-4 focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-ink">
          <FaMagnifyingGlass size={16} className="shrink-0" />
          <input
            value={filters.q}
            onChange={(e) => onChange({ q: e.target.value })}
            placeholder="What do you need done?"
            aria-label="What do you need done?"
            className="w-full min-w-0 bg-transparent outline-none placeholder:text-body"
          />
          {filters.q && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => onChange({ q: "" })}
              className="shrink-0 rounded-full p-1.5 hover:bg-pressed"
            >
              <FaXmark size={14} />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onNearMe}
          aria-label="Near me"
          title="Near me"
          className="icon-button"
        >
          <FaLocationCrosshairs size={16} />
        </button>

        <Dialog.Root>
          <Dialog.Trigger>
            <button
              type="button"
              aria-label="Filters"
              title="Filters"
              className="icon-button relative"
            >
              <FaSliders size={16} />
              {activeCount > 0 && (
                <span className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-ink text-xs font-medium text-on-ink">
                  {activeCount}
                </span>
              )}
            </button>
          </Dialog.Trigger>

          <Dialog.Content style={{ maxWidth: 420 }}>
            <Dialog.Title>Filters</Dialog.Title>

            <p className="mb-2 mt-4 text-sm font-medium">Job type</p>
            <div className="flex flex-wrap gap-2">
              <Chip
                active={!filters.jobType}
                onClick={() => onChange({ jobType: "" })}
              >
                Any
              </Chip>
              {Object.entries(JOB_TYPE_LABEL).map(([value, label]) => (
                <Chip
                  key={value}
                  active={filters.jobType === value}
                  onClick={() => onChange({ jobType: value })}
                >
                  {label}
                </Chip>
              ))}
            </div>

            <p className="mb-2 mt-5 text-sm font-medium">Max rate ($)</p>
            <input
              type="number"
              min={0}
              value={filters.maxRate}
              onChange={(e) => onChange({ maxRate: e.target.value })}
              placeholder="Any budget"
              className="h-13 w-full rounded-lg bg-softer px-4 outline-none placeholder:text-body focus:outline-2 focus:-outline-offset-2 focus:outline-ink"
            />

            <p className="mb-2 mt-5 text-sm font-medium">Sort by</p>
            <RadioGroup.Root
              value={filters.sort}
              onValueChange={(sort) =>
                onChange({ sort: sort as GigFilters["sort"] })
              }
            >
              <RadioGroup.Item value="recommended">
                Newest first
              </RadioGroup.Item>
              <RadioGroup.Item value="price_asc">
                Price: low to high
              </RadioGroup.Item>
              <RadioGroup.Item value="price_desc">
                Price: high to low
              </RadioGroup.Item>
              <RadioGroup.Item value="nearest" disabled={!hasLocation}>
                Nearest first {!hasLocation && "(tap “Near me” to enable)"}
              </RadioGroup.Item>
            </RadioGroup.Root>

            <div className="mt-6 flex items-center justify-between">
              <Button
                variant="soft"

                onClick={() =>
                  onChange({ jobType: "", maxRate: "", sort: "recommended" })
                }
              >
                Reset all
              </Button>
              <Dialog.Close>
                <Button>Show results</Button>
              </Dialog.Close>
            </div>
          </Dialog.Content>
        </Dialog.Root>
      </div>

      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 lg:mx-0 lg:flex-wrap lg:px-0">
        <Chip
          active={!filters.professionId}
          onClick={() => onChange({ professionId: "" })}
        >
          All
        </Chip>
        {professions.map((p) => (
          <Chip
            key={p.id}
            active={filters.professionId === p.id}
            onClick={() =>
              onChange({
                professionId: filters.professionId === p.id ? "" : p.id,
              })
            }
          >
            <ProfessionIcon title={p.title} />
            {p.title}
          </Chip>
        ))}
      </div>
    </div>
  );
};

export default SearchFilterBar;
