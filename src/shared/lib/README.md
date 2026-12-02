# src/shared/lib

Pure helpers plus the logger (the only code allowed to use `console`) and the error-report hook.

**Allowed imports:** `src/shared/lib` only.

| Module                 | Purpose                                                                                                                                                                                                              |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stock.ts`             | Stock state from a quantity snapshot (`stockStateOf`, `canAdd`); `gone`                                                                                                                                              |
| `cart.ts`              | Pure cart line transitions capped by known stock; stock and price revalidation (`reconcileLines`, `lineAvailability`, `checkoutReadiness`, `priceBlockers`), `estimateOf` (minor units) and the `CheckoutInput` type |
| `useDebouncedValue.ts` | A value once it has stopped changing (250 ms default), for typed search                                                                                                                                              |
| `useDelayedFlag.ts`    | True once work has run for 300 ms, so loading states never flash                                                                                                                                                     |
| `polling.ts`           | `pendingPollDelay(attempt)`: 3 s × 10, then 6 s, 12 s and 15 s onwards                                                                                                                                               |
| `money.ts`             | `Money`, the single currency formatter `formatMoney`, `formatAmount` (two decimals, no currency), `minorUnits`/`fromMinorUnits`, `isSupportedCurrency`, `sameMoney`                                                  |
