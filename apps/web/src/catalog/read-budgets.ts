// Allow transport time outside the API's 5 s / 10 s database budgets.
// Optional promotions have a smaller share of the initial page render.
export const readBudget = {
  catalog: 8000,
  yearbook: 15000,
  showcase: 6000,
  initialShowcase: 1500,
  advertising: 1000,
} as const
