"use client";
import { getSocket } from "@/app/chats/socket";
import { Skeleton } from "@/app/components";
import { Notification } from "@/prisma/models";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import classnames from "classnames";
import Link from "next/link";
import { useEffect, useState } from "react";
import { FaBell, FaClipboardList, FaRegCommentDots } from "react-icons/fa";

const typeIcons = {
  MESSAGE: <FaRegCommentDots size={18} />,
  ORDER: <FaClipboardList size={18} />,
  SYSTEM: <FaBell size={18} />,
};

const formatWhen = (at: string | Date) => {
  const date = new Date(at);
  const isToday = new Date().toDateString() === date.toDateString();
  return isToday
    ? date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleDateString();
};

const NotificationsPage = () => {
  const queryClient = useQueryClient();
  // Snapshot of which notifications were unread when the page opened, so the
  // highlight survives the mark-all-read below.
  const [freshIds, setFreshIds] = useState<Set<string>>();

  const { data, isLoading } = useQuery({
    queryKey: ["notifications"],
    queryFn: () =>
      axios
        .get<{ notifications: Notification[]; unread: number }>(
          "/api/notifications"
        )
        .then((res) => res.data),
  });

  useEffect(() => {
    if (!data || freshIds) return;
    // Intentional one-time snapshot of the unread ids from the first fetch,
    // so the "new" highlight survives the mark-all-read call below.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFreshIds(
      new Set(data.notifications.filter((n) => !n.is_read).map((n) => n.id))
    );
    if (data.unread > 0)
      axios.patch("/api/notifications").then(() => {
        queryClient.invalidateQueries({ queryKey: ["notifications"] });
      });
  }, [data, freshIds, queryClient]);

  useEffect(() => {
    const socket = getSocket();
    const invalidate = () =>
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    socket.on("notification:new", invalidate);
    return () => {
      socket.off("notification:new", invalidate);
    };
  }, [queryClient]);

  return (
    <div className="mx-auto w-full max-w-3xl">
      <h1>Alerts</h1>
      {isLoading && <Skeleton count={5} height="4rem" />}
      {data?.notifications.length === 0 && (
        <div className="flex flex-col items-center gap-3 rounded-2xl bg-softer px-6 py-16 text-center">
          <FaBell size={36} className="text-mute" />
          <p className="font-medium">You are all caught up</p>
          <p className="max-w-xs text-sm text-body">
            New messages and order updates show up here.
          </p>
        </div>
      )}
      {!!data?.notifications.length && (
        <ul className="divide-y divide-pressed border-y border-pressed">
          {data.notifications.map((notification) => {
            const isFresh = freshIds?.has(notification.id);
            const className = "flex items-center gap-4 py-4 transition sm:px-3";
            const inner = (
              <>
                <span
                  className={classnames(
                    "grid h-11 w-11 shrink-0 place-items-center rounded-full",
                    isFresh ? "bg-ink text-on-ink" : "bg-soft"
                  )}
                >
                  {typeIcons[notification.type]}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className={classnames(isFresh && "font-medium")}>
                      {notification.title}
                      {isFresh && <span className="sr-only"> (new)</span>}
                    </p>
                    <time className="shrink-0 text-xs text-body">
                      {formatWhen(notification.at)}
                    </time>
                  </div>
                  <p className="mt-0.5 truncate text-sm text-body">
                    {notification.body}
                  </p>
                </div>
              </>
            );
            return (
              <li key={notification.id}>
                {notification.link ? (
                  <Link
                    href={notification.link}
                    className={classnames(className, "hover:bg-softer")}
                  >
                    {inner}
                  </Link>
                ) : (
                  <div className={className}>{inner}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default NotificationsPage;

export const dynamic = "force-dynamic";
