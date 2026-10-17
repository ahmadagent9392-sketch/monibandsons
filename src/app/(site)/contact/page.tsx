import type { Metadata } from "next";
import { Suspense } from "react";
import { SITE, WHATSAPP } from "@/content/site";
import { getSiteUrl } from "@/lib/catalog/public";
import { mapsLink, telLink, whatsappLink } from "@/lib/site/links";
import { getSiteBranches } from "@/lib/site/public-data";
import { submitInquiry } from "./actions";
import { InquiryForm } from "./inquiry-form";

export const metadata: Metadata = {
  title: "Contact us",
  description: `Contact ${SITE.name}: our shops, phone numbers and an inquiry form.`,
  alternates: { canonical: `${getSiteUrl()}/contact` },
};

async function ShopList() {
  let branches;
  try {
    branches = await getSiteBranches();
  } catch {
    // A failed read must not look like "no shops"; the form below still works.
    return (
      <p role="alert" className="text-sm text-muted-foreground">
        We could not load our shop list right now. Please try again in a few minutes, or use the form or WhatsApp.
      </p>
    );
  }

  if (branches.length === 0) {
    return <p className="text-sm text-muted-foreground">Our shop details will be listed here soon.</p>;
  }

  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {branches.map((branch) => {
        const tel = telLink(branch.phone);
        const map = mapsLink(branch.address, branch.name);
        return (
          <li key={branch.name} className="rounded-lg border p-5">
            <h3 className="font-semibold">{branch.name}</h3>
            {branch.address && <p className="mt-2 text-sm">{branch.address}</p>}
            {branch.phone && (
              <p className="mt-1 text-sm">
                {tel ? (
                  <a href={tel} className="hover:underline">
                    {branch.phone}
                  </a>
                ) : (
                  branch.phone
                )}
              </p>
            )}
            {map && (
              <a
                href={map}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-block text-sm font-medium hover:underline"
              >
                Open in Google Maps
              </a>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export default function ContactPage() {
  const whatsapp = whatsappLink(WHATSAPP.number, WHATSAPP.message);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-semibold">Contact us</h1>
      <p className="mt-2 text-muted-foreground">Visit one of our shops, call us, or send a message.</p>

      <div className="mt-8 grid gap-10 lg:grid-cols-2">
        <section aria-labelledby="shops-heading">
          <h2 id="shops-heading" className="mb-4 text-xl font-semibold">
            Our shops
          </h2>
          <Suspense fallback={<p className="text-sm text-muted-foreground">Loading shops...</p>}>
            <ShopList />
          </Suspense>
          {whatsapp && (
            <p className="mt-6">
              <a
                href={whatsapp}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium hover:underline"
              >
                Chat with us on WhatsApp
              </a>
            </p>
          )}
        </section>

        <section aria-labelledby="inquiry-heading">
          <h2 id="inquiry-heading" className="mb-4 text-xl font-semibold">
            Send us a message
          </h2>
          <InquiryForm action={submitInquiry} />
        </section>
      </div>
    </main>
  );
}
