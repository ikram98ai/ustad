import { Skeleton } from "@/app/components";

const LoadingChatPage = () => {
  return (
    <div className="mx-auto flex h-full w-full max-w-3xl flex-col gap-3">
      <div className="flex shrink-0 items-center gap-3 rounded-2xl bg-softer px-3 py-2.5">
        <Skeleton circle width="2.25rem" height="2.25rem" />
        <Skeleton circle width="2.5rem" height="2.5rem" />
        <div className="flex-1">
          <Skeleton width="10rem" />
          <Skeleton width="4rem" />
        </div>
      </div>
      <div className="min-h-0 flex-1 animate-pulse rounded-2xl bg-softer" />
      <div className="flex shrink-0 items-center gap-2">
        <div className="h-13 flex-1 animate-pulse rounded-lg bg-soft" />
        <div className="h-11 w-11 animate-pulse rounded-full bg-soft" />
      </div>
    </div>
  );
};

export default LoadingChatPage;
