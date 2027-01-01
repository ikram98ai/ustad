import { PropsWithChildren } from "react";
import { FaCircleExclamation } from "react-icons/fa6";

// The palette has no red, so the icon and weight carry the meaning.
const ErrorMessage = ({ children }: PropsWithChildren) => {
  if (!children) return null;

  return (
    <p
      role="alert"
      className="mt-1.5 flex items-center gap-1.5 text-sm font-medium text-ink"
    >
      <FaCircleExclamation size={14} className="shrink-0" />
      {children}
    </p>
  );
};

export default ErrorMessage;
