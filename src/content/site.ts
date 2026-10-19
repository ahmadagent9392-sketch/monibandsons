// All text of the business website (home, about, the 3 divisions) and the
// WhatsApp number, in one place (007 D4). Everything marked PLACEHOLDER is
// stand-in copy: the owner replaces it with the client's real text before the
// demo (domain.md Q24). Content editing in the admin is feature 008 (bonus).

export const SITE = {
  name: "Munzir and Sons",
  // Shown under the name on the home page.
  tagline: "PLACEHOLDER: one-line description of the business.",
  description: "Munzir and Sons Group: products, services and shops.",
} as const;

// PLACEHOLDER number: country code and number, digits only (no + or spaces).
export const WHATSAPP = {
  number: "920000000000",
  message: "Hello Munzir and Sons, I would like to ask about ",
} as const;

export const HOME = {
  heading: "Munzir and Sons Group",
  intro: [
    "PLACEHOLDER: a short welcome paragraph about the business, who it serves and where.",
  ],
} as const;

export const ABOUT = {
  heading: "About us",
  paragraphs: [
    "PLACEHOLDER: the story of Munzir and Sons Group, how it started and what it stands for.",
    "PLACEHOLDER: a second paragraph, for example the branches, the team or the years in business.",
  ],
} as const;

export const DIVISIONS = [
  {
    slug: "associates",
    name: "Munzir and Sons Associates",
    summary: "PLACEHOLDER: one sentence about what Munzir and Sons Associates does.",
    paragraphs: [
      "PLACEHOLDER: describe Munzir and Sons Associates, its customers and how it works.",
    ],
    services: [
      "PLACEHOLDER: service one",
      "PLACEHOLDER: service two",
      "PLACEHOLDER: service three",
    ],
  },
  {
    slug: "solution-hub",
    name: "The Solution Hub",
    summary: "PLACEHOLDER: one sentence about what The Solution Hub does.",
    paragraphs: ["PLACEHOLDER: describe The Solution Hub, its customers and how it works."],
    services: [
      "PLACEHOLDER: service one",
      "PLACEHOLDER: service two",
      "PLACEHOLDER: service three",
    ],
  },
  {
    slug: "social-media",
    name: "Munzir and Sons Social Media Services",
    summary: "PLACEHOLDER: one sentence about what the Social Media Services division does.",
    paragraphs: [
      "PLACEHOLDER: describe Munzir and Sons Social Media Services, its customers and how it works.",
    ],
    services: [
      "PLACEHOLDER: service one",
      "PLACEHOLDER: service two",
      "PLACEHOLDER: service three",
    ],
  },
] as const;

export type Division = (typeof DIVISIONS)[number];

export function findDivision(slug: string): Division | undefined {
  return DIVISIONS.find((d) => d.slug === slug);
}

// Bank account shown after a bank-transfer order (009 P7). PLACEHOLDER until
// the client gives the real details (domain.md Q27).
export const BANK = {
  bank: "PLACEHOLDER: bank name",
  accountTitle: "PLACEHOLDER: account title",
  accountNumber: "PLACEHOLDER: account number or IBAN",
} as const;
