import { SiteShell, siteMetadata } from "@/components/site/site-shell";

export const metadata = siteMetadata;

export default function SiteLayout({ children }: LayoutProps<"/">) {
  return <SiteShell>{children}</SiteShell>;
}
