"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, Lock, AlertCircle } from "lucide-react";
import { Button, Card, Input } from "@/components/care/ui";

export default function CareLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sign-in failed.");
        setLoading(false);
        return;
      }
      router.push("/care");
      router.refresh();
    } catch {
      setError("Network error while signing in. Please try again.");
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-warm-ivory flex flex-col justify-center px-4 py-10">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center mb-6">
        <div className="w-12 h-12 rounded-2xl bg-forest-green text-white flex items-center justify-center mx-auto mb-3 shadow-xs">
          <ShieldCheck className="w-6 h-6 text-warm-gold-light" aria-hidden="true" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold text-main-text">BORN CARE</h1>
        <p className="text-sm text-secondary-text mt-1">
          BORN FOUNDATION — Attendance Management System
        </p>
      </div>

      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <Card className="p-6 sm:p-8">
          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <Input
              label="Staff Email Address"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@bornfoundation.org"
            />

            <Input
              label="Password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
            />

            <Button type="submit" className="w-full" size="lg" disabled={loading}>
              <Lock className="w-4 h-4" aria-hidden="true" />
              {loading ? "Signing in..." : "Sign In to BORN CARE"}
            </Button>
          </form>

          <div className="mt-6 pt-5 border-t border-border text-xs text-secondary-text space-y-2">
            <p className="font-semibold text-main-text">Authorised Staff Access Only</p>
            <p>
              Public registration is disabled. New staff accounts are created and assigned
              only by a Super Administrator.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
