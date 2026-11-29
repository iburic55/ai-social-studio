import { requireContext } from "@/lib/context";
import { adminSnapshot } from "@/lib/services/admin";
import { AdminDashboard } from "@/components/admin-dashboard";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const ctx = await requireContext();
  const snap = await adminSnapshot(ctx);
  return (
    <div className="ambient min-h-screen">
      <div className="mx-auto max-w-7xl px-5 py-8 lg:px-10 lg:py-10">
        <AdminDashboard initial={{ ...snap, health: [] }} />
      </div>
    </div>
  );
}
