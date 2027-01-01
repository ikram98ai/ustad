"use client";

import ErrorMessage from "@/app/components/ErrorMessage";
import FieldLabel from "@/app/components/FieldLabel";
import Spinner from "@/app/components/Spinner";
import { gigSchema } from "@/app/validationSchemas";
import { zodResolver } from "@hookform/resolvers/zod";
import { Gig, JobType, Profession } from "@/prisma/models";
import { Button, Select, TextField } from "@radix-ui/themes";
import axios from "axios";
import "easymde/dist/easymde.min.css";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import SimpleMDE from "react-simplemde-editor";
import { z } from "zod";
import { JOB_TYPE_LABEL } from "@/app/lib/format";
import { LatLng } from "@/app/lib/geo";

const LocationPicker = dynamic(() => import("./LocationPicker"), {
  ssr: false,
  loading: () => <div className="h-56 animate-pulse rounded-2xl bg-soft" />,
});

type GigFormData = z.infer<typeof gigSchema>;

const GigForm = ({
  gig,
  professions,
}: {
  gig?: Gig;
  professions: Profession[];
}) => {
  const router = useRouter();
  const [error, setError] = useState("");
  const [isSubmitting, setSubmitting] = useState(false);
  const [coords, setCoords] = useState<LatLng | null>(
    gig?.latitude != null && gig?.longitude != null
      ? { lat: gig.latitude, lng: gig.longitude }
      : null
  );

  const job_types = Object.values(JobType);

  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<GigFormData>({
    resolver: zodResolver(gigSchema),
    defaultValues: {
      latitude: gig?.latitude ?? null,
      longitude: gig?.longitude ?? null,
    },
  });

  const onPickLocation = (loc: LatLng) => {
    setCoords(loc);
    setValue("latitude", loc.lat);
    setValue("longitude", loc.lng);
  };

  const onSubmit = handleSubmit(async (data) => {
    try {
      setSubmitting(true);
      if (gig) await axios.patch("/api/gigs/" + gig.id, data);
      else await axios.post("/api/gigs", data);
      router.push("/");
      router.refresh();
    } catch (error) {
      setSubmitting(false);
      setError("An unexpected error occurred.");
    }
  });

  return (
    <div className="mx-auto max-w-xl">
      <h1 className="mb-1!">{gig ? "Edit your gig" : "Become an ustad"}</h1>
      <p className="mb-6 text-body">
        {gig
          ? "Changes show on the map as soon as you save."
          : "Publish a gig and customers nearby will find you on the map."}
      </p>
      <form className="space-y-5" onSubmit={onSubmit}>
        <div>
          <FieldLabel htmlFor="gig-title">Title</FieldLabel>
          <TextField.Root
            id="gig-title"
            defaultValue={gig?.title}
            placeholder="e.g. House wiring and breaker repair"
            {...register("title")}
          />
          <ErrorMessage>{errors.title?.message}</ErrorMessage>
        </div>

        <div>
          <FieldLabel htmlFor="gig-profession">Profession</FieldLabel>
          <Controller
            name="professionId"
            control={control}
            defaultValue={gig?.professionId.toString()}
            render={({ field }) => (
              <Select.Root {...field} onValueChange={field.onChange}>
                <Select.Trigger id="gig-profession" placeholder="Choose one" />
                <Select.Content>
                  {professions?.map((profession) => (
                    <Select.Item key={profession.id} value={profession.id}>
                      {profession.title}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select.Root>
            )}
          />
          <ErrorMessage>{errors.professionId && "Choose a profession."}</ErrorMessage>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div>
            <FieldLabel htmlFor="gig-rate">Rate ($)</FieldLabel>
            <TextField.Root
              id="gig-rate"
              type="number"
              defaultValue={gig?.rate}
              placeholder="0"
              {...register("rate")}
            />
            <ErrorMessage>{errors.rate?.message}</ErrorMessage>
          </div>
          <div>
            <FieldLabel htmlFor="gig-job-type">Job type</FieldLabel>
            <Controller
              name="job_type"
              control={control}
              defaultValue={gig?.job_type}
              render={({ field }) => (
                <Select.Root {...field} onValueChange={field.onChange}>
                  <Select.Trigger id="gig-job-type" placeholder="Choose one" />
                  <Select.Content>
                    {job_types?.map((job_type) => (
                      <Select.Item key={job_type} value={job_type}>
                        {JOB_TYPE_LABEL[job_type]}
                      </Select.Item>
                    ))}
                  </Select.Content>
                </Select.Root>
              )}
            />
            <ErrorMessage>{errors.job_type && "Choose a job type."}</ErrorMessage>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <FieldLabel htmlFor="gig-range">Range (km)</FieldLabel>
            <TextField.Root
              id="gig-range"
              type="number"
              defaultValue={gig?.range}
              placeholder="0"
              {...register("range")}
            />
            <ErrorMessage>{errors.range?.message}</ErrorMessage>
          </div>
        </div>

        <div>
          <p className="text-sm font-medium">Where do you work from?</p>
          <p className="mb-2 text-sm text-body">
            Customers find you on the map by this pin. Your range extends from
            here.
          </p>
          <LocationPicker value={coords} onChange={onPickLocation} />
        </div>

        <div>
          <FieldLabel htmlFor="gig-address" optional>
            Address or area shown to customers
          </FieldLabel>
          <TextField.Root
            id="gig-address"
            defaultValue={gig?.address ?? undefined}
            placeholder="e.g. F-7 Markaz, Islamabad"
            {...register("address")}
          />
          <ErrorMessage>{errors.address?.message}</ErrorMessage>
        </div>

        <div>
          <p className="mb-1.5 text-sm font-medium">Description</p>
          <Controller
            name="description"
            control={control}
            defaultValue={gig?.description}
            render={({ field }) => (
              <SimpleMDE
                placeholder="Your experience and what the job includes"
                {...field}
              />
            )}
          />
          <ErrorMessage>{errors.description?.message}</ErrorMessage>
        </div>

        <ErrorMessage>{error}</ErrorMessage>
        <Button disabled={isSubmitting} className="w-full!">
          {gig ? "Save changes" : "Publish gig"} {isSubmitting && <Spinner />}
        </Button>
      </form>
    </div>
  );
};

export default GigForm;
