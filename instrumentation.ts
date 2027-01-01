import type { Instrumentation } from "next";
import { logError } from "@/app/lib/logError";

// Next calls this for every error in a page or an API route.
export const onRequestError: Instrumentation.onRequestError = (
  error,
  request,
  context
) => {
  logError(`${request.method} ${context.routePath}`, error);
};
