const LoadingProfilePage = () => {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8">
      <div className="h-60 animate-pulse rounded-2xl bg-soft" />
      <div className="grid grid-cols-2 gap-3">
        {[1, 2].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-2xl bg-soft" />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-2xl bg-soft" />
        ))}
      </div>
      <div className="h-40 animate-pulse rounded-2xl bg-soft" />
    </div>
  );
};

export default LoadingProfilePage;
