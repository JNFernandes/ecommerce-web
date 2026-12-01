import { LoadingRegion, Skeleton } from '@/shared/ui/Skeleton';

/**
 * The loading state of a page that is still being fetched: nothing for 300 ms, then a skeleton
 * shaped like a page (heading, intro, content block), announced politely.
 */
export function PageSkeleton() {
  return (
    <LoadingRegion label="Loading the page">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-4 w-full max-w-prose" />
      <Skeleton className="h-32 w-full" />
    </LoadingRegion>
  );
}
