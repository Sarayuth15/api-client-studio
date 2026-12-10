import {
  BookOpenIcon,
  FolderTreeIcon,
  HistoryIcon,
  InfoIcon,
  LayersIcon,
  SendIcon,
  SettingsIcon,
} from "lucide-react";

export const NAV_LINKS = [
  { href: "/workspace", label: "Workspace", icon: SendIcon },
  { href: "/collections", label: "Collections", icon: FolderTreeIcon },
  { href: "/history", label: "History", icon: HistoryIcon },
  { href: "/environments", label: "Environments", icon: LayersIcon },
  { href: "/learn", label: "Learn", icon: BookOpenIcon },
  { href: "/settings", label: "Settings", icon: SettingsIcon },
  { href: "/about", label: "About", icon: InfoIcon },
] as const;
