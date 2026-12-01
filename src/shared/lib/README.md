# src/shared/lib

Pure helpers plus the logger (the only code allowed to use `console`) and the error-report hook.

**Allowed imports:** `src/shared/lib` only.

| Module                 | Purpose                                                                 |
| ---------------------- | ----------------------------------------------------------------------- |
| `stock.ts`             | Stock state from a quantity snapshot (`stockStateOf`, `canAdd`)         |
| `cart.ts`              | Pure cart line transitions capped by known stock                        |
| `useDebouncedValue.ts` | A value once it has stopped changing (250 ms default), for typed search |
