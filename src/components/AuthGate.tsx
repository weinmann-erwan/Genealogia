import { AlertCircle, Lock, LogIn } from 'lucide-react';
import { useState } from 'react';
import { getSupabaseClient } from '../lib/supabase';

function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'Email ou mot de passe incorrect.';
  }
  if (lower.includes('email not confirmed')) {
    return "Cette adresse email n'a pas encore été confirmée.";
  }
  if (lower.includes('too many requests') || lower.includes('rate limit')) {
    return 'Trop de tentatives. Patientez quelques instants avant de réessayer.';
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'Erreur réseau : impossible de joindre le serveur Supabase.';
  }
  return message;
}

export function AuthGate() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Veuillez saisir votre adresse email et votre mot de passe.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const supabase = getSupabaseClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) {
        setError(translateAuthError(signInError.message));
      }
    } catch (err) {
      setError(
        err instanceof Error ? translateAuthError(err.message) : 'Connexion impossible.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-full items-center justify-center overflow-hidden bg-paper p-6">
      {/* Trame papier discrète */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          backgroundImage: 'radial-gradient(#D8D0C0 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}
      />

      <div className="relative w-full max-w-md overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-float)] animate-modal">
        <div className="border-b border-border bg-paper/75 px-8 py-7 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-sage text-paper shadow-xs">
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" aria-hidden="true">
              <circle cx="12" cy="6.5" r="2.6" stroke="currentColor" strokeWidth="1.7" />
              <circle cx="6.5" cy="17.5" r="2.4" stroke="#E0C38E" strokeWidth="1.7" />
              <circle cx="17.5" cy="17.5" r="2.4" stroke="#E0C38E" strokeWidth="1.7" />
              <path
                d="M12 9.1v3.2M12 12.3c0 1.8-5.5 1-5.5 2.8M12 12.3c0 1.8 5.5 1 5.5 2.8"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </div>
          <h1 className="mt-4 font-serif text-3xl font-semibold tracking-tight text-ink">
            Lignées
          </h1>
          <p className="mt-1 text-xs font-medium uppercase tracking-[0.16em] text-gold">
            Archives familiales privées
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-8 py-7">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="mb-1.5 block text-xs font-medium text-muted">
              Adresse email
            </label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              autoFocus
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nom@famille.fr"
              className="h-10 w-full rounded-lg border border-border bg-paper px-3.5 text-sm text-ink placeholder:text-muted/70 focus:border-sage focus:bg-card focus:outline-none focus:ring-2 focus:ring-sage/15"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="mb-1.5 block text-xs font-medium text-muted">
              Mot de passe
            </label>
            <input
              id="auth-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="h-10 w-full rounded-lg border border-border bg-paper px-3.5 text-sm text-ink placeholder:text-muted/70 focus:border-sage focus:bg-card focus:outline-none focus:ring-2 focus:ring-sage/15"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="mt-2 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-sage px-4 text-sm font-medium text-paper shadow-xs transition-colors hover:bg-sage-dark disabled:opacity-55"
          >
            <LogIn className="h-4 w-4" />
            {loading ? 'Connexion en cours…' : 'Se connecter'}
          </button>

          <p className="flex items-center justify-center gap-1.5 pt-2 text-[11px] text-muted">
            <Lock className="h-3 w-3 text-gold" />
            Accès strictement réservé aux membres autorisés.
          </p>
        </form>
      </div>
    </div>
  );
}
