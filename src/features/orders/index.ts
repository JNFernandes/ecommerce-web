/**
 * The orders feature's eager public surface: no screens, so importing it stays light. The screens
 * are in `./pages`, imported lazily by the router so they stay in their own chunk.
 */
export { ordersKeys } from './ordersKeys';
