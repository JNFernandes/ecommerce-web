/**
 * The assistant feature's single key factory (principle I). A conversation is keyed by its id;
 * its query keeps nothing once the page is left (`gcTime: 0`, research R3).
 */
export const assistantKeys = {
  all: ['assistant'] as const,
  conversation: (id: string) => ['assistant', 'conversation', id] as const,
};
