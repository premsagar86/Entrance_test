import { Spinner } from "@/components/admin";

export default function Loading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-app p-4">
      <Spinner label="Loading test..." />
    </div>
  );
}
