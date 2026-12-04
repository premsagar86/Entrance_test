import { SpringIn } from "@/components/motion";

/** Remounts on navigation so each admin page springs in cleanly without blocking input. */
export default function PanelTemplate({ children }: { children: React.ReactNode }) {
  return <SpringIn>{children}</SpringIn>;
}
