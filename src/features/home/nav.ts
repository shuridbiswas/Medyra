import { CareerIcon, CommunitiesIcon, ConnectionsIcon, HomeIcon, MentorshipIcon, MessagesIcon, ProfileIcon, QuestionIcon, SaveIcon, SettingsIcon, type IconType } from "@/components/icons";

export type AppNavItem = {
  key: string;
  label: string;
  href: string;
  icon: IconType;
  /** True for modules that are not built yet; their page says so plainly. */
  soon?: boolean;
  /** Primary items fill the sidebar; secondary ones sit below a divider. */
  group: "primary" | "secondary";
};

/** Signed-in navigation. "Soon" items lead to an informational page, never to a fake feature. */
export function appNav(username: string | null): AppNavItem[] {
  return [
    { key: "home", label: "Home", href: "/", icon: HomeIcon, group: "primary" },
    { key: "network", label: "Network", href: "/network", icon: ConnectionsIcon, group: "primary" },
    {
      key: "communities",
      label: "Communities",
      href: "/communities",
      icon: CommunitiesIcon,
      group: "primary",
    },
    { key: "forums", label: "Forums", href: "/forums", icon: QuestionIcon, group: "primary" },
    { key: "messages", label: "Messages", href: "/messages", icon: MessagesIcon, group: "primary" },
    {
      key: "mentorship",
      label: "Mentorship",
      href: "/mentorship",
      icon: MentorshipIcon,
      group: "primary",
    },
    { key: "saved", label: "Saved", href: "/saved", icon: SaveIcon, group: "primary" },
    {
      key: "profile",
      label: "Profile",
      href: username ? `/profile/${username}` : "/profile/edit",
      icon: ProfileIcon,
      group: "primary",
    },
    {
      key: "careers",
      label: "Careers",
      href: "/careers",
      icon: CareerIcon,
      soon: true,
      group: "secondary",
    },
    { key: "settings", label: "Settings", href: "/settings", icon: SettingsIcon, group: "secondary" },
  ];
}

export const isActivePath = (pathname: string, href: string) =>
  pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));
