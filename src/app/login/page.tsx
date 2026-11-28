import { serverEnv } from "@/lib/util/env";
import { LoginForm } from "./login-form";

export const metadata = { title: "Prijava" };

export default function LoginPage() {
  const env = serverEnv();
  return (
    <div className="grid min-h-[80vh] place-items-center px-5">
      <div className="w-full max-w-sm rounded-xl border border-line bg-panel p-6">
        <h1 className="font-display text-2xl font-bold tracking-tight">Prijava</h1>
        {env.dataBackend !== "supabase" ? (
          <p className="mt-2 text-sm text-muted">Aplikacija radi u lokalnom načinu (DATA_BACKEND=local) s jednim lokalnim korisnikom — prijava nije potrebna.</p>
        ) : (
          <LoginForm url={env.supabaseUrl} anonKey={env.supabaseAnonKey} />
        )}
      </div>
    </div>
  );
}
