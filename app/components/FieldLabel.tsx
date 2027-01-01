import { PropsWithChildren } from "react";

const FieldLabel = ({
  htmlFor,
  optional = false,
  children,
}: PropsWithChildren<{ htmlFor?: string; optional?: boolean }>) => (
  <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium">
    {children}
    {optional && <span className="font-normal text-body"> (optional)</span>}
  </label>
);

export default FieldLabel;
