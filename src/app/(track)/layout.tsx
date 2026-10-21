import { SiteShell, siteMetadata } from "@/components/site/site-shell";

// /track looks like the website but stays in its own route group (013 P4).
export const metadata = siteMetadata;

export default function TrackLayout({ children }: LayoutProps<"/">) {
  return <SiteShell>{children}</SiteShell>;
}
