"use client";
import { themeStore } from "@/app/lib/theme";
import { Avatar } from "@radix-ui/themes";
import cn from "classnames";
import { signOut, useSession } from "next-auth/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { FaCircleHalfStroke } from "react-icons/fa6";
import Logo from "./Logo";
import MobileSettingsMenu from "./MobileSettingsMenu";
import NotificationBadge from "./NotificationBadge";

const links = [
  { label: "Explore", href: "/", root: "/" },
  { label: "Orders", href: "/orders/list", root: "/orders" },
  { label: "Chats", href: "/chats", root: "/chats" },
];

/** The bar across the top. Below lg, the bottom dock holds the links. */
const TopNav = () => {
  const currentPath = usePathname();
  const { data: session, status } = useSession();
  const theme = useSyncExternalStore(
    themeStore.subscribe,
    themeStore.get,
    themeStore.getServer
  );
  const themeLabel = theme === "dark" ? "Light mode" : "Dark mode";

  return (
    <header className="z-40 shrink-0 bg-canvas">
      <div className="flex h-16 items-center gap-8 px-4 lg:px-8">
        <Link href="/" className="flex items-center gap-2">
          <Logo size={32} />
          <span className="text-display-sm font-bold">Ustad</span>
        </Link>

        <nav className="hidden h-full items-center gap-1 lg:flex">
          {links.map((link) => {
            const isActive =
              link.root === "/"
                ? currentPath === "/"
                : currentPath.startsWith(link.root);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "relative flex h-full items-center px-4 font-medium",
                  isActive
                    ? "after:absolute after:inset-x-4 after:bottom-0 after:h-0.75 after:bg-ink"
                    : "text-body transition hover:text-ink"
                )}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <Link
            href="/gigs/new"
            className="pill pill-sm hidden transition hover:bg-soft sm:inline-flex"
          >
            Become an Ustad
          </Link>

          <div className="hidden items-center gap-2 lg:flex">
            <button
              type="button"
              onClick={themeStore.toggle}
              aria-label={themeLabel}
              title={themeLabel}
              className="icon-button"
            >
              <FaCircleHalfStroke size={16} />
            </button>
            {session ? (
              <>
                <Link
                  href="/notifications"
                  aria-label="Alerts"
                  title="Alerts"
                  className="icon-button"
                >
                  <NotificationBadge />
                </Link>
                <Link
                  href="/profile"
                  aria-label="Profile"
                  title="Profile"
                  className="rounded-full"
                >
                  <Avatar
                    src={session.user.image ?? undefined}
                    fallback={session.user.name?.[0]?.toUpperCase() ?? "?"}
                    size="4"
                    radius="full"
                    referrerPolicy="no-referrer"
                    className="h-11! w-11!"
                  />
                </Link>
                <button
                  type="button"
                  onClick={() => signOut({ callbackUrl: "/" })}
                  className="pill pill-sm pill-gray"
                >
                  Log out
                </button>
              </>
            ) : (
              status === "unauthenticated" && (
                <>
                  <Link href="/auth/signin" className="pill pill-sm pill-gray">
                    Sign in
                  </Link>
                  <Link href="/auth/signup" className="pill pill-sm pill-black">
                    Sign up
                  </Link>
                </>
              )
            )}
          </div>

          <div className="lg:hidden">
            <MobileSettingsMenu />
          </div>
        </div>
      </div>
    </header>
  );
};

export default TopNav;
