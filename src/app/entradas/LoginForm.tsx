"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import { unlockEntries } from "@/app/actions";

export default function LoginForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  return (
    <form
      className="entries-login"
      onSubmit={async (e) => {
        e.preventDefault();
        if (loading) return;
        setLoading(true);
        setError("");
        try {
          const res = await unlockEntries(password);
          if (res.ok) {
            setPassword("");
            router.refresh();
          } else {
            setError(res.message);
          }
        } catch {
          setError("No pude validar la clave. Inténtalo de nuevo.");
        } finally {
          setLoading(false);
        }
      }}
    >
      <div className="poc-icon">
        <Lock size={24} />
      </div>
      <h2>Registro protegido</h2>
      <p>Escribe la clave de acceso para ver las entradas registradas.</p>
      <input
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="Clave de acceso"
        aria-label="Clave de acceso"
        autoComplete="current-password"
        maxLength={200}
        autoFocus
      />
      {error && <div className="entries-login-error">{error}</div>}
      <button type="submit" className="btn btn-primary" disabled={loading || !password.trim()}>
        {loading ? "Validando…" : "Entrar"}
      </button>
    </form>
  );
}
