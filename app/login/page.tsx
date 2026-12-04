"use client";

import { useActionState, useState } from "react";
import Image from "next/image";
import { Eye, EyeOff, LoaderCircle } from "lucide-react";
import { GlassPanel } from "@/components/glass";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { login } from "./actions";

export default function LoginPage() {
  const [state, action, pending] = useActionState(login, null);
  const invalid = state ? true : undefined;
  const [verPin, setVerPin] = useState(false);

  return (
    <main className="grid min-h-svh place-items-center px-4 py-10">
      <GlassPanel className="w-full max-w-sm p-6 sm:p-8">
        <h1>
          <Image src="/brand/olaf/logotipo.png" alt="OLAF" width={1970} height={628} sizes="160px" priority className="mx-auto h-12 w-auto" />
        </h1>
        <p className="mt-5 text-center font-display text-xl leading-tight text-balance">Te damos la bienvenida a Olaf Osteria</p>
        <p className="mt-1 text-center text-sm text-muted-foreground">Entra con tu usuario y PIN</p>

        <form action={action} className="mt-8 grid gap-5">
          <div className="grid gap-2">
            <Label htmlFor="email">Usuario</Label>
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
            <Label htmlFor="password">PIN</Label>
            <div className="relative">
              <Input
                id="password"
                name="password"
                type={verPin ? "text" : "password"}
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                title="Tu PIN de 6 números"
                autoComplete="current-password"
                required
                aria-invalid={invalid}
                aria-describedby={state ? "login-error" : undefined}
                className="h-11 bg-white/70 pr-12"
              />
              <button
                type="button"
                onClick={() => setVerPin((v) => !v)}
                aria-label={verPin ? "Ocultar PIN" : "Mostrar PIN"}
                aria-pressed={verPin}
                className="absolute inset-y-0 right-0 inline-flex w-11 cursor-pointer items-center justify-center rounded-r-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                {verPin ? <EyeOff className="size-5" strokeWidth={1.75} aria-hidden /> : <Eye className="size-5" strokeWidth={1.75} aria-hidden />}
              </button>
            </div>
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
