import { Skeleton } from "@/app/components";
import PageContainer from "@/app/components/PageContainer";

const LoadingOrderPage = () => {
  return (
    <PageContainer className="max-w-3xl">
      <h1 className="mb-1!">Orders</h1>
      <p className="mb-4 text-body">
        Offers you’ve placed and work coming into your gigs.
      </p>
      <div className="mb-4 h-13 w-56 animate-pulse rounded-full bg-soft" />
      <div className="mb-4 flex gap-2">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-9 w-24 animate-pulse rounded-full bg-soft"
          />
        ))}
      </div>
      <div className="divide-y divide-pressed border-y border-pressed">
        {[1, 2, 3, 4, 5].map((order) => (
          <div key={order} className="flex items-center gap-4 py-4 sm:px-3">
            <Skeleton width="2.75rem" height="2.75rem" circle />
            <div className="flex-1">
              <Skeleton width="12rem" />
              <Skeleton width="55%" />
            </div>
            <div className="w-24">
              <Skeleton />
              <Skeleton />
            </div>
          </div>
        ))}
      </div>
    </PageContainer>
  );
};

export default LoadingOrderPage;
