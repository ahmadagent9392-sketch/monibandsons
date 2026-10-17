// Shared by the staging seed script and the RLS tests. Staging only.

export const TEST_EMAIL_DOMAIN = "rls-test.example.com";

export const SEED_BRANCHES = [
  { name: "RLS Test Shop", code: "RLSSHOP", kind: "shop" },
  { name: "RLS Test Godown", code: "RLSGDN", kind: "godown" },
] as const;

export type SeedRole = "owner" | "branch_manager" | "cashier" | "online_staff";

export type SeedUser = {
  key: "owner" | "manager" | "cashier" | "online" | "inactive";
  email: string;
  fullName: string;
  role: SeedRole;
  isActive: boolean;
  branches: readonly string[];
};

const email = (local: string) => `${local}@${TEST_EMAIL_DOMAIN}`;

export const SEED_USERS: readonly SeedUser[] = [
  {
    key: "owner",
    email: email("owner"),
    fullName: "Test Owner",
    role: "owner",
    isActive: true,
    branches: [],
  },
  {
    key: "manager",
    email: email("manager"),
    fullName: "Test Branch Manager",
    role: "branch_manager",
    isActive: true,
    branches: ["RLS Test Shop"],
  },
  {
    key: "cashier",
    email: email("cashier"),
    fullName: "Test Cashier",
    role: "cashier",
    isActive: true,
    branches: ["RLS Test Shop"],
  },
  {
    key: "online",
    email: email("online"),
    fullName: "Test Online Staff",
    role: "online_staff",
    isActive: true,
    branches: ["RLS Test Shop"],
  },
  // Deactivated in the profile but NOT banned in Auth, so RLS (not the login
  // ban) is what the tests exercise.
  {
    key: "inactive",
    email: email("inactive"),
    fullName: "Test Inactive Staff",
    role: "cashier",
    isActive: false,
    branches: ["RLS Test Shop"],
  },
];
