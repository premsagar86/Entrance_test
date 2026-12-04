import { Panel, Skeleton, SkeletonCards, SkeletonRows } from "@/components/admin";

export default function AdminLoading() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-72" />
      </div>
      <SkeletonCards count={4} />
      <Panel>
        <SkeletonRows rows={5} />
      </Panel>
    </div>
  );
}
