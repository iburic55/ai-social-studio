import { requireContext } from "@/lib/context";
import { adminSnapshot } from "@/lib/services/admin";
import { adminGate } from "@/lib/secrets/admin-session";
import { loginLockedFor } from "@/lib/secrets/vault";
import { AdminDashboard } from "@/components/admin-dashboard";
import { AdminGate, AdminSessionBar } from "@/components/admin-gate";
import { FeatureToggles } from "@/components/features";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin" };

export default async function AdminPage() {
  const ctx = await requireContext();
  const gate = await adminGate();
  if (!gate.authed) {
    return (
      <div className="ambient min-h-screen px-5 py-10">
        <AdminGate configured={gate.configured} lockedForMs={loginLockedFor()} />
      </div>
    );
  }
  const snap = await adminSnapshot(ctx);
  return (
    <div className="ambient min-h-screen">
      <div className="mx-auto max-w-7xl px-5 py-8 lg:px-10 lg:py-10">
        {!gate.hosted && <AdminSessionBar remainingMs={gate.remainingMs} />}
        <AdminDashboard initial={{ ...snap, health: [] }} hosted={gate.hosted} />
        <section className="mt-8">
          <h2 className="mb-3 font-display text-[18px] font-semibold">Funkcije aplikacije</h2>
          <FeatureToggles />
        </section>
      </div>
    </div>
  );
}
