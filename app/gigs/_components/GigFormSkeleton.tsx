import { Box } from "@radix-ui/themes";
import React from "react";
import { Skeleton } from "@/app/components";

const GigFormSkeleton = () => {
  return (
    <Box className="mx-auto max-w-xl">
      <Skeleton height="2rem" />
      <Skeleton height="20rem" />
    </Box>
  );
};

export default GigFormSkeleton;
