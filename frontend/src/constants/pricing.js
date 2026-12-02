// Public subscription prices in so'm, per billing period (months).
// `limit` is the top of the plan's student range; the next plan starts at limit + 1.
// The premium plan (1000+ students) has no fixed price — it is agreed with sales.
export const PLAN_PERIODS = [1, 3, 6, 12];

export const PLANS = [
    { id: 'small', limit: 100, prices: { 1: 300000, 3: 750000, 6: 1320000, 12: 2400000 } },
    { id: 'medium', limit: 300, popular: true, prices: { 1: 500000, 3: 1250000, 6: 2200000, 12: 4000000 } },
    { id: 'large', limit: 600, prices: { 1: 800000, 3: 1800000, 6: 3240000, 12: 6000000 } },
    { id: 'enterprise', limit: 1000, prices: { 1: 1000000, 3: 2400000, 6: 4500000, 12: 8500000 } },
    { id: 'premium', limit: null, prices: null },
];

// Discount of a multi-month price against paying monthly, in whole percent.
export const planSaving = (plan, months) => {
    if (!plan.prices || months === 1) return 0;
    const full = plan.prices[1] * months;
    return Math.round(((full - plan.prices[months]) / full) * 100);
};

export const PAID_PLANS = PLANS.filter((p) => p.prices);

// Reads ?plan=&period= from the pricing section, falling back to the popular plan / 1 month
export const readPlan = (params) => {
    const plan = PAID_PLANS.find((p) => p.id === params.get('plan')) || PAID_PLANS.find((p) => p.popular) || PAID_PLANS[0];
    const period = Number(params.get('period'));
    return { plan, period: PLAN_PERIODS.includes(period) ? period : 1 };
};
