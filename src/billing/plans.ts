export type Plan = {
  id: "free" | "starter" | "professional" | "agency" | "enterprise";
  name: string;
  /** US dollars a month. Absent when the price is agreed with the customer. */
  monthlyUsd?: number;
  /** Showrooms that can be live at once. Absent when agreed with the customer. */
  liveShowrooms?: number;
  summary: string;
};

export const PLANS: Plan[] = [
  {
    id: "free",
    name: "Free",
    monthlyUsd: 0,
    liveShowrooms: 0,
    summary: "Create one showroom and preview it in private.",
  },
  {
    id: "starter",
    name: "Starter",
    monthlyUsd: 199,
    liveShowrooms: 1,
    summary: "For a single development.",
  },
  {
    id: "professional",
    name: "Professional",
    monthlyUsd: 599,
    liveShowrooms: 5,
    summary: "For developers selling several projects.",
  },
  {
    id: "agency",
    name: "Agency",
    monthlyUsd: 1499,
    liveShowrooms: 20,
    summary: "For studios and agencies with many clients.",
  },
  {
    id: "enterprise",
    name: "Enterprise",
    summary: "For larger portfolios.",
  },
];
