"use client";

import { useState, useEffect, ReactNode } from "react";
import Link from "next/link";

export default function AdminLayout({ children }: { children: ReactNode }) {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    // Check if we have a valid session by trying a protected endpoint
    fetch("/api/health")
      .then((r) => {
        setAuthenticated(r.ok);
      })
      .catch(() => setAuthenticated(false));
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });

    if (res.ok) {
      setAuthenticated(true);
    } else {
      setError("Mot de passe incorrect");
    }
  }

  if (authenticated === null) {
    return (
      <div className="min-h-screen bg-[#fafafa] flex items-center justify-center">
        <div className="animate-pulse text-[#999]">Chargement...</div>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="min-h-screen bg-[#fafafa] flex items-center justify-center">
        <form
          onSubmit={handleLogin}
          className="bg-white rounded-xl border border-[#e5e5e5] p-8 w-full max-w-sm shadow-sm"
        >
          <h1 className="text-xl font-bold text-[#1a1a1a] mb-1">
            Gold Digger
          </h1>
          <p className="text-sm text-[#666] mb-6">
            Acces administrateur requis
          </p>

          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Mot de passe"
            className="w-full px-4 py-2.5 bg-[#fafafa] border border-[#e5e5e5] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#1a1a1a] text-[#1a1a1a] placeholder:text-[#ccc] mb-3"
            autoFocus
          />

          {error && (
            <p className="text-xs text-red-500 mb-3">{error}</p>
          )}

          <button
            type="submit"
            className="w-full py-2.5 bg-[#1a1a1a] text-white rounded-lg text-sm font-medium hover:bg-[#333] transition-colors"
          >
            Connexion
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#fafafa]">
      <header className="bg-white border-b border-[#e5e5e5]">
        <div className="max-w-6xl mx-auto px-6 py-3 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <span className="text-lg font-bold text-[#1a1a1a]">
              Gold Digger
            </span>
            <span className="text-xs px-2 py-0.5 bg-amber-100 text-amber-700 rounded-full font-medium">
              v2
            </span>
          </Link>

          <nav className="flex items-center gap-4">
            <Link
              href="/admin"
              className="text-xs text-[#999] hover:text-[#1a1a1a] transition-colors"
            >
              Admin
            </Link>
          </nav>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8">{children}</main>
    </div>
  );
}
