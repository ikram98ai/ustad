import cn from "classnames";

/** Centers page content; only the explore map runs full-bleed. */
const PageContainer = ({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) => (
  <div className={cn("mx-auto w-full max-w-5xl", className)}>{children}</div>
);

export default PageContainer;
