import { PageHeader } from "@/components/page";
import { FeatureToggles } from "@/components/features";
import { SettingsExtras } from "@/components/settings-extras";

export const metadata = { title: "Postavke" };

export default function SettingsPage() {
  return (
    <div className="ambient min-h-screen">
      <div className="mx-auto max-w-6xl px-5 py-8 lg:px-10 lg:py-10">
        <PageHeader eyebrow="Postavke" title="Što želiš vidjeti" subtitle="Sve što zadatak traži uvijek je uključeno. Dodatke uključi po želji; promjena vrijedi odmah i pamti se." />
        <FeatureToggles />
        <SettingsExtras />
      </div>
    </div>
  );
}
