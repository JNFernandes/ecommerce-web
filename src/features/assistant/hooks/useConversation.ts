import { queryOptions, useQuery } from '@tanstack/react-query';
import { getConversation } from '@/shared/api/services/assistant';
import { assistantKeys } from '../assistantKeys';

/**
 * The open conversation read back (research R3): fresh on every mount (`refetchOnMount: 'always'`),
 * never refetched in the background (`staleTime: Infinity`, no focus refetch) so it cannot
 * duplicate the live turns, and dropped from memory as soon as the page is left (`gcTime: 0`).
 */
export function conversationQuery(id: string) {
  return queryOptions({
    queryKey: assistantKeys.conversation(id),
    queryFn: ({ signal }) => getConversation(id, { signal }),
    refetchOnMount: 'always',
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    gcTime: 0,
  });
}

/** The conversation `id`, or no query at all while no conversation is open. */
export function useConversation(id: string | null) {
  return useQuery({
    ...conversationQuery(id ?? ''),
    enabled: id !== null,
  });
}
