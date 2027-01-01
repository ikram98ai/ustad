import Logo from "@/app/components/Logo";
import { PropsWithChildren, ReactNode } from "react";

interface Props {
  title: string;
  subtitle: string;
  footer?: ReactNode;
}

/** A black band with the promise, beside a card with the form. */
const AuthShell = ({
  title,
  subtitle,
  footer,
  children,
}: PropsWithChildren<Props>) => (
  <div className="mx-auto grid min-h-full w-full max-w-300 gap-8 lg:grid-cols-2">
    <div className="hidden flex-col justify-between rounded-2xl bg-band p-8 text-white lg:flex">
      <Logo size={56} />
      <div>
        <p className="max-w-md text-display-xxl font-bold">
          Skilled hands, close to home
        </p>
        <p className="mt-4 max-w-sm text-lg font-medium text-[#afafaf]">
          Find electricians, plumbers, tutors and more on the map, agree on a
          rate in chat, and track the job to the end.
        </p>
      </div>
    </div>
    <div className="flex items-center justify-center">
      <div className="w-full max-w-md lg:py-6">
        <h1 className="mb-1!">{title}</h1>
        <p className="mb-6 text-body">{subtitle}</p>
        {children}
        {footer && <p className="mt-6 text-body">{footer}</p>}
      </div>
    </div>
  </div>
);

export default AuthShell;
