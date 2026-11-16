"use client";

import { useActionState } from "react";
import { LoaderCircle } from "lucide-react";
import { GlassPanel } from "@/components/glass";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { login } from "./actions";

export default function LoginPage() {
  const [state, action, pending] = useActionState(login, null);
  const invalid = state ? true : undefined;

  return (
    <main className="grid min-h-svh place-items-center px-4 py-10">
      <GlassPanel className="w-full max-w-sm p-6 sm:p-8">
        <h1 className="text-center font-display text-5xl leading-none">Testarudo</h1>
        <p className="mt-2 text-center text-sm text-muted-foreground">Entra con tu usuario y PIN</p>

        <form action={action} className="mt-8 grid gap-5">
          <div className="grid gap-2">
            <Label htmlFor="email">Usuario o correo</Label>
            <Input
              id="email"
              name="email"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              required
              defaultValue={state?.email}
              aria-invalid={invalid}
              aria-describedby={state ? "login-error" : undefined}
              className="h-11 bg-white/70"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="password">PIN o contraseña</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              aria-invalid={invalid}
              aria-describedby={state ? "login-error" : undefined}
              className="h-11 bg-white/70"
            />
            {state && (
              <p id="login-error" role="alert" className="text-sm text-destructive">
                {state.error}
              </p>
            )}
          </div>
          <Button type="submit" disabled={pending} className="h-11 text-sm">
            {pending && <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />}
            {pending ? "Entrando" : "Entrar"}
          </Button>
        </form>
      </GlassPanel>
    </main>
  );
}
