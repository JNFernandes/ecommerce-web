/** The element id of tab `id` of `Tabs`; the panel's `aria-labelledby` points at the selected one. */
export function tabIdOf(panelId: string, id: string): string {
  return `${panelId}-tab-${id}`;
}
