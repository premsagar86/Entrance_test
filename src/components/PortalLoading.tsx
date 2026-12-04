import { Panel, Skeleton, SkeletonRows } from "@/components/admin";

export function PortalLoading() {
  return (
    <div className="mx-auto min-w-0 max-w-6xl space-y-6 px-4 py-6 sm:px-8 lg:py-8">
      <Skeleton className="h-8 w-44" />
      <Panel>
        <SkeletonRows rows={4} />
      </Panel>
    </div>
  );
}
