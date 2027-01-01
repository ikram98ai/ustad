"use client";
import { ErrorMessage, Spinner } from "@/app/components";
import FieldLabel from "@/app/components/FieldLabel";
import { JOB_TYPE_LABEL } from "@/app/lib/format";
import { orderSchema } from "@/app/validationSchemas";
import { zodResolver } from "@hookform/resolvers/zod";
import { JobType } from "@/prisma/models";
import {
  Button,
  Dialog,
  Flex,
  TextField,
  Select,
  Box,
  TextArea,
} from "@radix-ui/themes";
import axios from "axios";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import React, { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import toast from "react-hot-toast";

type OrderFormData = z.infer<typeof orderSchema>;

interface Props {
  gigId: string;
  // When provided, the button hides for the gig's own owner — you can't
  // order your own gig (the API rejects it too).
  ownerId?: string;
  // A white pill for cards in a list, so the screen keeps one black button.
  subtle?: boolean;
}

const GigOrder = ({ gigId, ownerId, subtle = false }: Props) => {
  const router = useRouter();
  const { data: session } = useSession();
  const isOwnGig = !!ownerId && session?.user.id === ownerId;
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<OrderFormData>({
    resolver: zodResolver(orderSchema),
  });
  const [isSubmitting, setSubmitting] = useState(false);
  const job_types = Object.values(JobType);

  const onSubmit = handleSubmit(async (data) => {
    try {
      setSubmitting(true);
      await axios.post(`/api/gigs/${gigId}/orders`, data);
      router.push("/orders/list");
      router.refresh();
    } catch (error) {
      setSubmitting(false);
      toast.error(
        axios.isAxiosError(error) && error.response?.status === 429
          ? error.response.data.error
          : "An unexpected error occurred."
      );
    }
  });

  if (isOwnGig) return null;

  return (
    <>
      <Dialog.Root>
        <Dialog.Trigger>
          {subtle ? (
            <button
              type="button"
              className="pill pill-sm bg-canvas transition hover:bg-pressed"
            >
              Order
            </button>
          ) : (
            <Button>Order</Button>
          )}
        </Dialog.Trigger>

        <Dialog.Content style={{ maxWidth: 450 }}>
          <Dialog.Title>Place an order</Dialog.Title>
          <form className="space-y-4" onSubmit={onSubmit}>
            <Flex gap="3">
              <Box className="flex-1">
                <FieldLabel htmlFor="order-rate">Your rate ($)</FieldLabel>
                <TextField.Root
                  id="order-rate"
                  pattern="^\d*(\.\d{0,2})?$"
                  placeholder="0"
                  {...register("rate")}
                />
                <ErrorMessage>{errors.rate?.message}</ErrorMessage>
              </Box>
              <Box className="flex-1">
                <FieldLabel htmlFor="order-job-type">Job type</FieldLabel>
                <Controller
                  name="job_type"
                  control={control}
                  render={({ field }) => (
                    <Select.Root {...field} onValueChange={field.onChange}>
                      <Select.Trigger
                        id="order-job-type"
                        placeholder="Choose one"
                      />
                      <Select.Content>
                        <Select.Group>
                          {job_types?.map((job_type) => (
                            <Select.Item key={job_type} value={job_type}>
                              {JOB_TYPE_LABEL[job_type]}
                            </Select.Item>
                          ))}
                        </Select.Group>
                      </Select.Content>
                    </Select.Root>
                  )}
                />
                <ErrorMessage>{errors.job_type && "Choose a job type."}</ErrorMessage>
              </Box>
            </Flex>
            <div>
              <FieldLabel htmlFor="order-requirements">
                What needs doing?
              </FieldLabel>
              <TextArea
                id="order-requirements"
                placeholder="Describe the job, the place and the time"
                {...register("requirements")}
              />
              <ErrorMessage>{errors.requirements?.message}</ErrorMessage>
            </div>

            <Flex gap="3" mt="4" justify="end">
              <Dialog.Close>
                <Button variant="soft">Cancel</Button>
              </Dialog.Close>
              <Button type="submit" disabled={isSubmitting}>
                {"Request order"} {isSubmitting && <Spinner />}
              </Button>
            </Flex>
          </form>
        </Dialog.Content>
      </Dialog.Root>
    </>
  );
};

export default GigOrder;
