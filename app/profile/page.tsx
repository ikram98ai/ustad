import authOptions from "@/app/auth/authOptions";
import { formatRate } from "@/app/lib/format";
import prisma from "@/prisma/client";
import { OrderStatus } from "@/prisma/models";
import { Avatar } from "@radix-ui/themes";
import cn from "classnames";
import { getServerSession } from "next-auth";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  FaChevronRight,
  FaEnvelope,
  FaPhone,
  FaPlus,
  FaScrewdriverWrench,
} from "react-icons/fa6";

type StatusCounts = { status: OrderStatus; _count: { _all: number } }[];

const countOf = (rows: StatusCounts, ...statuses: OrderStatus[]) =>
  rows
    .filter((row) => statuses.includes(row.status))
    .reduce((sum, row) => sum + row._count._all, 0);

const Stat = ({
  label,
  value,
  hint,
  large = false,
}: {
  label: string;
  value: string | number;
  hint?: string;
  large?: boolean;
}) => (
  <div className="rounded-2xl bg-softer p-5">
    <p className="text-sm text-body">{label}</p>
    <p
      className={cn(
        "mt-1 font-bold",
        large ? "text-display-xl" : "text-display-md"
      )}
    >
      {value}
    </p>
    {hint && <p className="mt-0.5 text-xs text-body">{hint}</p>}
  </div>
);

const SectionHeader = ({
  title,
  href,
  linkLabel,
}: {
  title: string;
  href?: string;
  linkLabel?: string;
}) => (
  <div className="mb-2.5 flex items-baseline justify-between">
    <h2>{title}</h2>
    {href && (
      <Link
        href={href}
        className="text-sm font-medium underline-offset-4 hover:underline"
      >
        {linkLabel} →
      </Link>
    )}
  </div>
);

const ProfilePage = async () => {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/auth/signin?callbackUrl=/profile");
  const userId = session.user.id;

  const [user, gigs, receivedByStatus, earned, placedByStatus, spent] =
    await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { name: true, email: true, image: true, phone: true },
      }),
      prisma.gig.findMany({
        where: { userId },
        include: {
          profession: { select: { title: true } },
          _count: { select: { orders: true } },
        },
        orderBy: { created_at: "desc" },
      }),
      prisma.order.groupBy({
        by: ["status"],
        _count: { _all: true },
        where: { gigUser: { userId } },
      }),
      prisma.order.aggregate({
        _sum: { rate: true },
        where: { status: "COMPLETED", gigUser: { userId } },
      }),
      prisma.order.groupBy({
        by: ["status"],
        _count: { _all: true },
        where: { userId },
      }),
      prisma.order.aggregate({
        _sum: { rate: true },
        where: { status: "COMPLETED", userId },
      }),
    ]);

  const isUstad = gigs.length > 0;
  const receivedTotal = receivedByStatus.reduce(
    (sum, row) => sum + row._count._all,
    0
  );
  const placedTotal = placedByStatus.reduce(
    (sum, row) => sum + row._count._all,
    0
  );
  const receivedCompleted = countOf(receivedByStatus, "COMPLETED");
  const placedCompleted = countOf(placedByStatus, "COMPLETED");

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8">
      {/* Identity */}
      <div className="rounded-2xl bg-band p-6 text-white sm:p-8">
        <div className="flex items-start justify-between gap-3">
          <Avatar
            src={user?.image ?? undefined}
            fallback={user?.name?.charAt(0).toUpperCase() ?? "?"}
            size="7"
            radius="full"
            referrerPolicy="no-referrer"
          />
          <Link href="/auth/complete-profile" className="pill pill-white">
            Edit profile
          </Link>
        </div>
        <h1 className="mt-5 mb-1! wrap-anywhere">
          {user?.name ?? "Unnamed user"}
        </h1>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[#afafaf]">
          {user?.email && (
            <span className="flex items-center gap-2 wrap-anywhere">
              <FaEnvelope size={14} className="shrink-0" />
              {user.email}
            </span>
          )}
          {user?.phone && (
            <span className="flex items-center gap-2">
              <FaPhone size={14} className="shrink-0" />
              {user.phone}
            </span>
          )}
        </div>
      </div>

      {/* Money at a glance */}
      <div className="grid grid-cols-2 gap-3">
        <Stat
          large
          label="Earned as ustad"
          value={`$${earned._sum.rate ?? 0}`}
          hint={`from ${receivedCompleted} completed order${
            receivedCompleted === 1 ? "" : "s"
          }`}
        />
        <Stat
          large
          label="Spent as customer"
          value={`$${spent._sum.rate ?? 0}`}
          hint={`across ${placedCompleted} completed order${
            placedCompleted === 1 ? "" : "s"
          }`}
        />
      </div>

      {/* Ustad activity */}
      {isUstad ? (
        <section>
          <SectionHeader
            title="Gig activity"
            href="/orders/list?type=received"
            linkLabel="Received orders"
          />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Stat
              label="Active gigs"
              value={gigs.filter((gig) => gig.is_active).length}
            />
            <Stat label="Orders received" value={receivedTotal} />
            <Stat
              label="In progress"
              value={countOf(receivedByStatus, "ACCEPTED")}
            />
            <Stat label="Completed" value={receivedCompleted} />
            <Stat
              label="Declined"
              value={countOf(receivedByStatus, "CANCELLED", "REJECTED")}
              hint="cancelled or rejected"
            />
          </div>
        </section>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-2xl bg-softer px-6 py-10 text-center">
          <FaScrewdriverWrench size={30} className="text-mute" />
          <p className="font-medium">Become an ustad</p>
          <p className="max-w-sm text-sm text-body">
            Publish a gig with your skills, rate and service area. Customers
            nearby will find you on the map.
          </p>
          <Link
            href="/gigs/new"
            className="pill pill-black mt-2"
          >
            Create your first gig
          </Link>
        </div>
      )}

      {/* Customer activity */}
      <section>
        <SectionHeader
          title="Customer activity"
          href="/orders/list?type=placed"
          linkLabel="Placed orders"
        />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Orders placed" value={placedTotal} />
          <Stat
            label="In progress"
            value={countOf(placedByStatus, "ACCEPTED")}
          />
          <Stat label="Completed" value={placedCompleted} />
          <Stat label="Cancelled" value={countOf(placedByStatus, "CANCELLED")} />
        </div>
      </section>

      {/* Gigs */}
      {isUstad && (
        <section>
          <div className="mb-2.5 flex items-center justify-between">
            <h2>Your gigs</h2>
            <Link
              href="/gigs/new"
              className="pill pill-sm pill-gray"
            >
              <FaPlus size={11} /> New gig
            </Link>
          </div>
          <ul className="divide-y divide-pressed border-y border-pressed">
            {gigs.map((gig) => (
              <li key={gig.id}>
                <Link
                  href={`/gigs/${gig.id}`}
                  className="flex items-center gap-3 py-4 transition hover:bg-softer sm:px-3"
                >
                  <span
                    title={gig.is_active ? "Active" : "Paused"}
                    className={cn(
                      "h-2.5 w-2.5 shrink-0 rounded-full",
                      gig.is_active ? "bg-ink" : "bg-mute"
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{gig.title}</p>
                    <p className="mt-0.5 truncate text-sm text-body">
                      {gig.profession.title} ·{" "}
                      {formatRate(gig.rate, gig.job_type)}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-soft px-2.5 py-1 text-xs font-medium text-body">
                    {gig._count.orders} order{gig._count.orders === 1 ? "" : "s"}
                  </span>
                  <FaChevronRight size={12} className="shrink-0 text-mute" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};

export default ProfilePage;

export const dynamic = "force-dynamic";
