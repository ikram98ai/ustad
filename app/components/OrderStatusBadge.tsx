import { OrderStatus } from "@/prisma/models";
import cn from "classnames";
import { IconType } from "react-icons";
import {
  FaBan,
  FaCheck,
  FaClock,
  FaScrewdriverWrench,
  FaXmark,
} from "react-icons/fa6";

// Told apart by icon, words and fill, never by hue.
const statusMap: Record<
  OrderStatus,
  { label: string; pill: string; icon: IconType }
> = {
  PENDING: {
    label: "Pending",
    pill: "bg-canvas text-ink ring-1 ring-inset ring-ink",
    icon: FaClock,
  },
  ACCEPTED: {
    label: "In progress",
    pill: "bg-ink text-on-ink",
    icon: FaScrewdriverWrench,
  },
  COMPLETED: {
    label: "Completed",
    pill: "bg-pressed text-ink",
    icon: FaCheck,
  },
  CANCELLED: {
    label: "Cancelled",
    pill: "bg-soft text-body",
    icon: FaBan,
  },
  REJECTED: {
    label: "Rejected",
    pill: "bg-soft text-body",
    icon: FaXmark,
  },
};

const OrderStatusBadge = ({ status }: { status: OrderStatus }) => {
  const { label, pill, icon: Icon } = statusMap[status];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium",
        pill
      )}
    >
      <Icon size={11} />
      {label}
    </span>
  );
};

export default OrderStatusBadge;
