/**
 * Pricing is configuration, not copy. Change prices, limits and features here;
 * the landing page and (later) the billing layer both read from this file.
 *
 * `stripePriceEnv` names the environment variable that will hold the Stripe
 * Price ID once payments are switched on. Nothing charges money today.
 *
 * `aiCreditsPerMonth` must match plan_allowance() in
 * supabase/migrations/0003_ai_and_credits.sql, which is what is enforced.
 */
export interface Plan {
  id: "free" | "plus" | "premium";
  name: string;
  monthlyPrice: number;
  summary: string;
  features: string[];
  limits: {
    storageMb: number;
    documentsPerMonth: number;
    aiCreditsPerMonth: number;
  };
  stripePriceEnv: string | null;
  highlighted?: boolean;
}

export const CURRENCY = { code: "EUR", symbol: "€" };

export const PAYMENTS_ENABLED = false;

export const PLANS: Plan[] = [
  {
    id: "free",
    name: "Free",
    monthlyPrice: 0,
    summary: "Everything you need to get organized.",
    features: [
      "Personalized workspace and subject folders",
      "25 document uploads a month",
      "Automatic filing by subject and topic",
      "30 AI credits a month",
    ],
    limits: { storageMb: 500, documentsPerMonth: 25, aiCreditsPerMonth: 30 },
    stripePriceEnv: null,
  },
  {
    id: "plus",
    name: "Plus",
    monthlyPrice: 4.99,
    summary: "For students who upload every week.",
    features: [
      "10 GB of storage",
      "300 document uploads a month",
      "600 AI credits a month",
      "Summaries, quizzes and examples with drawings",
      "Search by meaning across every year",
    ],
    limits: { storageMb: 10_000, documentsPerMonth: 300, aiCreditsPerMonth: 600 },
    stripePriceEnv: "STRIPE_PRICE_PLUS",
    highlighted: true,
  },
  {
    id: "premium",
    name: "Premium",
    monthlyPrice: 9.99,
    summary: "A tutor that knows your whole archive.",
    features: [
      "50 GB of storage",
      "1,000 document uploads a month",
      "2,500 AI credits a month",
      "Personalized exam preparation",
      "Learning insights across subjects",
    ],
    limits: { storageMb: 50_000, documentsPerMonth: 1000, aiCreditsPerMonth: 2500 },
    stripePriceEnv: "STRIPE_PRICE_PREMIUM",
  },
];

export function formatPrice(amount: number): string {
  if (amount === 0) return `${CURRENCY.symbol}0`;
  return `${CURRENCY.symbol}${amount.toFixed(2)}`;
}
