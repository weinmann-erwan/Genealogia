import { KeyRound, Terminal } from 'lucide-react';

export function SupabaseConfigGuide() {
  return (
    <div className="flex min-h-full items-center justify-center bg-paper p-6">
      <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-8 shadow-[var(--shadow-float)]">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-gold-soft text-[#7E6034] border border-gold/30">
          <KeyRound className="h-6 w-6" />
        </div>

        <h1 className="mt-5 text-center font-serif text-2xl font-semibold text-ink">
          Configuration Supabase requise
        </h1>
        <p className="mt-2 text-center text-sm leading-relaxed text-muted">
          Les variables d’environnement de votre projet cloud ne sont pas encore renseignées.
          Suivez ces étapes pour connecter <span className="font-medium text-ink">Lignées</span> :
        </p>

        <ol className="mt-6 space-y-3 rounded-xl border border-border bg-paper/70 p-4 text-xs leading-relaxed text-ink">
          <li>
            <span className="font-semibold text-sage">1.</span> Dupliquez le fichier{' '}
            <code className="rounded bg-card px-1.5 py-0.5 font-mono text-[11px] border border-border">
              .env.example
            </code>{' '}
            en{' '}
            <code className="rounded bg-card px-1.5 py-0.5 font-mono text-[11px] border border-border">
              .env
            </code>{' '}
            à la racine du projet.
          </li>
          <li>
            <span className="font-semibold text-sage">2.</span> Renseignez vos identifiants :
            <pre className="mt-2 overflow-x-auto rounded-lg border border-border bg-card p-3 font-mono text-[11px] text-ink">
{`VITE_SUPABASE_URL=https://votre-projet.supabase.co
VITE_SUPABASE_ANON_KEY=votre-cle-publique`}
            </pre>
          </li>
          <li className="flex items-start gap-2">
            <Terminal className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold" />
            <span>
              <span className="font-semibold text-sage">3.</span> Redémarrez le serveur de
              développement (<code className="font-mono text-[11px]">npm run dev</code>).
            </span>
          </li>
        </ol>
      </div>
    </div>
  );
}
