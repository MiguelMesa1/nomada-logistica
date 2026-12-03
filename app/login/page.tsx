import Link from "next/link";
import Image from "next/image";
import { ArrowRight, LockKeyhole, Mail, PackageCheck, Truck } from "lucide-react";
import { login } from "@/app/actions";
import { Brand } from "@/components/brand";
import { PasswordInput } from "@/components/password-input";
import { InstallApp } from "@/components/pwa";
import { Button } from "@/components/ui/button";
import { authConfig } from "@/lib/auth";
import { demo } from "@/lib/store";
import "./login.css";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; aviso?: string }> }) {
  const { error, aviso } = await searchParams;
  return <main className="login-layout">
    <header className="login-header">
      <Brand />
      <InstallApp withLabel />
    </header>
    <div className="login-main">
      <aside className="login-visual" aria-label="Operación logística">
        <div className="login-art" aria-hidden="true">
          <span className="login-art-icon login-art-package"><PackageCheck size={27} /></span>
          <Image className="login-mascot" src="/nomada-mascota.png" alt="" width={314} height={289}
            sizes="(max-width: 800px) 200px, 310px" />
          <span className="login-art-icon login-art-truck"><Truck size={25} /></span>
        </div>
        <div className="login-visual-copy">
          <h2>Operación logística</h2>
          <p>Bodega, despachos y seguimiento de pedidos en un solo lugar.</p>
        </div>
      </aside>
      <section className="login-card" aria-labelledby="login-title">
        <div className="login-emblem"><LockKeyhole size={24} aria-hidden="true" /></div>
        <div className="login-intro">
          <h1 id="login-title">Iniciar sesión</h1>
          <p>Usa el correo y la contraseña asignados a tu cuenta.</p>
        </div>
        {aviso === "clave-guardada" ? <p role="status" className="message">Contraseña actualizada. Ingresa con tu nueva contraseña.</p> : null}
        {demo ? <Link className="button button-primary login-submit" href="/">Abrir demostración <ArrowRight size={18} aria-hidden="true" /></Link> :
          authConfig() ? <form action={login} className="login-form">
            <label htmlFor="login-email">Correo electrónico
              <span className="login-email"><Mail size={18} aria-hidden="true" /><input id="login-email" name="email" type="email" autoComplete="username" maxLength={254} required /></span>
            </label>
            <div className="login-field">
              <label htmlFor="login-password">Contraseña</label>
              <PasswordInput id="login-password" name="password" autoComplete="current-password" maxLength={1024} required />
            </div>
            {error ? <p role="alert" className="warning">{error === "servicio" ? "El acceso no está disponible en este momento. Intenta de nuevo." : "Verifica tu correo, tu contraseña y que tu cuenta esté activa."}</p> : null}
            <Button type="submit" className="login-submit">Ingresar <ArrowRight size={18} aria-hidden="true" /></Button>
          </form> : <p role="status" className="warning">El acceso al portal está pendiente de configuración.</p>}
      </section>
    </div>
  </main>;
}
