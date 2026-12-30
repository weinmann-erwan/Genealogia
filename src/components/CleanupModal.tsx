import {
  AlertTriangle,
  CalendarX2,
  CheckCircle2,
  FileText,
  GitMerge,
  HeartPulse,
  Link2,
  MapPin,
  Sparkles,
  Trash2,
  UserX,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Person } from '../types/genealogy';
import { formatLifespan, getDisplayName } from '../utils/formatters';
import type { DuplicatePair, TreeHealthReport } from '../utils/treeCleanup';

type CleanupTab = 'duplicates' | 'dates' | 'unknowns';

interface CleanupModalProps {
  isOpen: boolean;
  report: TreeHealthReport | null;
  onClose: () => void;
  onMergePair: (keepId: string, removeId: string) => Promise<void>;
  onMergeAllCertain: () => Promise<void>;
  onMarkDeceased: (personIds: string[]) => Promise<void>;
  onDeleteUnknowns: (personIds: string[]) => Promise<void>;
  onOpenPerson: (personId: string) => void;
}

export function CleanupModal({
  isOpen,
  report,
  onClose,
  onMergePair,
  onMergeAllCertain,
  onMarkDeceased,
  onDeleteUnknowns,
  onOpenPerson,
}: CleanupModalProps) {
  const [activeTab, setActiveTab] = useState<CleanupTab>('duplicates');
  const [keepOverride, setKeepOverride] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !report) return;
    setErrorMsg(null);
    if (report.duplicates.length > 0) setActiveTab('duplicates');
    else if (report.staleLiving.length + report.dateAnomalies.length > 0) setActiveTab('dates');
    else if (report.uselessUnknowns.length > 0) setActiveTab('unknowns');
    else setActiveTab('duplicates');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen || !report) return null;

  const isBusy = busyKey !== null;
  const datesIssuesCount = report.staleLiving.length + report.dateAnomalies.length;

  const runAction = async (key: string, fn: () => Promise<void>) => {
    setBusyKey(key);
    setErrorMsg(null);
    try {
      await fn();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur lors de la mise à jour.');
    } finally {
      setBusyKey(null);
    }
  };

  const renderPersonSummaryCard = (
    pair: DuplicatePair,
    person: Person,
    score: { fields: number; links: number; media: number },
    isKept: boolean
  ) => (
    <div
      className={`flex flex-1 flex-col rounded-xl border p-3 transition-colors ${
        isKept
          ? 'border-sage bg-sage-soft/45'
          : 'border-border bg-paper/70 hover:border-border-strong'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-serif text-[14.5px] font-semibold text-ink">
            {getDisplayName(person, true)}
          </div>
          <div className="text-[11px] font-medium text-sage">{formatLifespan(person)}</div>
        </div>
        {isKept ? (
          <span className="shrink-0 rounded-full bg-sage px-2 py-0.5 text-[9.5px] font-semibold text-paper">
            Conservée
          </span>
        ) : (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => setKeepOverride((prev) => ({ ...prev, [pair.id]: person.id }))}
            className="shrink-0 rounded-full border border-border bg-card px-2 py-0.5 text-[9.5px] font-medium text-ink transition-colors hover:border-sage hover:text-sage"
          >
            Garder celle-ci
          </button>
        )}
      </div>

      {person.birthPlace && (
        <div className="mt-1.5 flex items-center gap-1 text-[11px] text-muted">
          <MapPin className="h-3 w-3 shrink-0 text-gold" />
          <span className="truncate">{person.birthPlace}</span>
        </div>
      )}

      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[10.5px] text-muted">
        <span className="inline-flex items-center gap-1 rounded-md bg-card px-1.5 py-0.5 border border-border/70">
          <Link2 className="h-2.5 w-2.5 text-sage" />
          {score.links} lien{score.links > 1 ? 's' : ''}
        </span>
        <span className="inline-flex items-center gap-1 rounded-md bg-card px-1.5 py-0.5 border border-border/70">
          <FileText className="h-2.5 w-2.5 text-gold" />
          {score.media} média{score.media > 1 ? 's' : ''}
        </span>
        <span className="rounded-md bg-card px-1.5 py-0.5 border border-border/70">
          {score.fields} champ{score.fields > 1 ? 's' : ''}
        </span>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-[900] flex items-center justify-center bg-ink/45 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cleanup-modal-title"
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-float)] animate-modal"
      >
        {/* En-tête */}
        <div className="flex items-start justify-between gap-4 border-b border-border bg-paper/70 px-6 py-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sage-soft text-sage border border-sage/20">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 id="cleanup-modal-title" className="font-serif text-xl font-semibold text-ink">
                Nettoyer &amp; fusionner l'arbre
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                {report.totalIssuesCount === 0
                  ? 'Aucune anomalie détectée — votre archive familiale est saine.'
                  : `${report.totalIssuesCount} point${report.totalIssuesCount > 1 ? 's' : ''} à vérifier. Toutes les modifications sont synchronisées avec Supabase et annulables (Ctrl+Z).`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            aria-label="Fermer"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-black/5 hover:text-ink disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Onglets */}
        <div className="flex items-center gap-1 border-b border-border bg-card px-6 pt-2">
          <button
            type="button"
            onClick={() => setActiveTab('duplicates')}
            className={`inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-xs font-medium transition-colors ${
              activeTab === 'duplicates'
                ? 'border-sage text-sage'
                : 'border-transparent text-muted hover:text-ink'
            }`}
          >
            <GitMerge className="h-3.5 w-3.5" />
            Doublons détectés
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                report.duplicates.length > 0
                  ? 'bg-gold-soft text-[#6D5025]'
                  : 'bg-paper text-muted'
              }`}
            >
              {report.duplicates.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('dates')}
            className={`inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-xs font-medium transition-colors ${
              activeTab === 'dates'
                ? 'border-sage text-sage'
                : 'border-transparent text-muted hover:text-ink'
            }`}
          >
            <HeartPulse className="h-3.5 w-3.5" />
            Statuts &amp; Dates
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                datesIssuesCount > 0 ? 'bg-gold-soft text-[#6D5025]' : 'bg-paper text-muted'
              }`}
            >
              {datesIssuesCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('unknowns')}
            className={`inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-xs font-medium transition-colors ${
              activeTab === 'unknowns'
                ? 'border-sage text-sage'
                : 'border-transparent text-muted hover:text-ink'
            }`}
          >
            <UserX className="h-3.5 w-3.5" />
            Fiches « Inconnu »
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                report.uselessUnknowns.length > 0
                  ? 'bg-gold-soft text-[#6D5025]'
                  : 'bg-paper text-muted'
              }`}
            >
              {report.uselessUnknowns.length}
            </span>
          </button>
        </div>

        {/* Contenu */}
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {errorMsg && (
            <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
              {errorMsg}
            </div>
          )}

          {/* ONGLET 1 : Doublons */}
          {activeTab === 'duplicates' && (
            <div className="space-y-4">
              {report.duplicates.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-border/80 bg-paper/60 px-6 py-10 text-center">
                  <CheckCircle2 className="h-9 w-9 text-sage" />
                  <p className="mt-3 font-serif text-lg font-semibold text-ink">
                    Aucun doublon détecté
                  </p>
                  <p className="mt-1 max-w-sm text-xs text-muted">
                    Toutes les fiches de votre arbre semblent distinctes (nom, prénom, dates et
                    parents comparés).
                  </p>
                </div>
              ) : (
                <>
                  {report.certainDuplicatesCount > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sage/25 bg-sage-soft/55 px-4 py-3">
                      <div className="text-xs text-ink">
                        <span className="font-semibold text-sage">
                          {report.certainDuplicatesCount} doublon
                          {report.certainDuplicatesCount > 1 ? 's' : ''} certain
                          {report.certainDuplicatesCount > 1 ? 's' : ''}
                        </span>{' '}
                        (nom, prénom et année de naissance strictement identiques).
                      </div>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void runAction('merge-all', onMergeAllCertain)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-sage px-3 text-xs font-semibold text-paper transition-colors hover:bg-sage-dark disabled:opacity-50"
                      >
                        <GitMerge className="h-3.5 w-3.5" />
                        {busyKey === 'merge-all'
                          ? 'Fusion en cours…'
                          : `Fusionner tous les doublons certains (${report.certainDuplicatesCount})`}
                      </button>
                    </div>
                  )}

                  {report.duplicates.map((pair) => {
                    const keepId = keepOverride[pair.id] ?? pair.recommendedKeepId;
                    const removeId = keepId === pair.personA.id ? pair.personB.id : pair.personA.id;

                    return (
                      <div
                        key={pair.id}
                        className="rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-card)]"
                      >
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                                pair.isCertain
                                  ? 'bg-sage-soft text-sage border border-sage/25'
                                  : 'bg-gold-soft text-[#6D5025] border border-gold/30'
                              }`}
                            >
                              {pair.isCertain ? 'Certain' : 'Probable'}
                            </span>
                            <span className="text-muted">{pair.reason}</span>
                          </div>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void runAction(`merge:${pair.id}`, () =>
                                onMergePair(keepId, removeId)
                              )
                            }
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-sage px-3 text-xs font-semibold text-paper transition-colors hover:bg-sage-dark disabled:opacity-50"
                          >
                            <GitMerge className="h-3.5 w-3.5" />
                            {busyKey === `merge:${pair.id}`
                              ? 'Fusion…'
                              : 'Fusionner en 1 clic'}
                          </button>
                        </div>

                        <div className="flex flex-col gap-2.5 sm:flex-row">
                          {renderPersonSummaryCard(
                            pair,
                            pair.personA,
                            pair.scoreA,
                            keepId === pair.personA.id
                          )}
                          {renderPersonSummaryCard(
                            pair,
                            pair.personB,
                            pair.scoreB,
                            keepId === pair.personB.id
                          )}
                        </div>
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          )}

          {/* ONGLET 2 : Statuts « En vie » & Dates incohérentes */}
          {activeTab === 'dates' && (
            <div className="space-y-6">
              {/* Statuts En vie */}
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-serif text-base font-semibold text-ink">
                      Ancêtres encore marqués « En vie » ({report.staleLiving.length})
                    </h3>
                    <p className="text-[11.5px] text-muted">
                      Personnes nées il y a plus de 105 ans ou ayant un enfant né il y a plus de
                      85 ans.
                    </p>
                  </div>
                  {report.staleLiving.length > 0 && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void runAction('mark-all-deceased', () =>
                          onMarkDeceased(report.staleLiving.map((s) => s.person.id))
                        )
                      }
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-sage px-3 text-xs font-semibold text-paper transition-colors hover:bg-sage-dark disabled:opacity-50"
                    >
                      {busyKey === 'mark-all-deceased'
                        ? 'Mise à jour…'
                        : `Marquer ces ${report.staleLiving.length} ancêtres comme décédés`}
                    </button>
                  )}
                </div>

                {report.staleLiving.length === 0 ? (
                  <div className="rounded-xl border border-border/80 bg-paper/60 px-4 py-4 text-xs text-muted flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-sage shrink-0" />
                    Aucun statut « En vie » incohérent détecté.
                  </div>
                ) : (
                  <ul className="divide-y divide-border/70 rounded-xl border border-border bg-paper/40">
                    {report.staleLiving.map((issue) => (
                      <li
                        key={issue.person.id}
                        className="flex items-center justify-between gap-3 px-4 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-serif text-[14px] font-semibold text-ink">
                            {getDisplayName(issue.person, false)}
                          </div>
                          <div className="text-[11px] text-muted">{issue.reason}</div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void runAction(`dec:${issue.person.id}`, () =>
                                onMarkDeceased([issue.person.id])
                              )
                            }
                            className="h-7 rounded-lg border border-border bg-card px-2.5 text-[11px] font-medium text-ink transition-colors hover:border-sage hover:text-sage"
                          >
                            Marquer décédé
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenPerson(issue.person.id);
                            }}
                            className="h-7 rounded-lg border border-border bg-card px-2.5 text-[11px] font-medium text-sage transition-colors hover:bg-sage-soft"
                          >
                            Ouvrir
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Dates impossibles */}
              <section className="space-y-3">
                <div>
                  <h3 className="font-serif text-base font-semibold text-ink">
                    Dates impossibles ({report.dateAnomalies.length})
                  </h3>
                  <p className="text-[11.5px] text-muted">
                    Décès antérieur à la naissance, longévité improbable ou écart d'âge parent /
                    enfant incohérent.
                  </p>
                </div>

                {report.dateAnomalies.length === 0 ? (
                  <div className="rounded-xl border border-border/80 bg-paper/60 px-4 py-4 text-xs text-muted flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-sage shrink-0" />
                    Aucune incohérence chronologique détectée.
                  </div>
                ) : (
                  <ul className="divide-y divide-border/70 rounded-xl border border-amber-200 bg-amber-50/40">
                    {report.dateAnomalies.map((issue, idx) => (
                      <li
                        key={`${issue.person.id}-${idx}`}
                        className="flex items-center justify-between gap-3 px-4 py-2.5"
                      >
                        <div className="flex min-w-0 items-start gap-2.5">
                          <CalendarX2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                          <div className="min-w-0">
                            <div className="truncate font-serif text-[14px] font-semibold text-ink">
                              {getDisplayName(issue.person, false)}
                            </div>
                            <div className="text-[11px] text-amber-900">{issue.reason}</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenPerson(issue.person.id);
                          }}
                          className="h-7 shrink-0 rounded-lg border border-amber-300 bg-card px-2.5 text-[11px] font-medium text-ink transition-colors hover:border-sage hover:text-sage"
                        >
                          Ouvrir la fiche
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}

          {/* ONGLET 3 : Fiches « Inconnu » inutiles */}
          {activeTab === 'unknowns' && (
            <div className="space-y-4">
              {report.uselessUnknowns.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-border/80 bg-paper/60 px-6 py-10 text-center">
                  <CheckCircle2 className="h-9 w-9 text-sage" />
                  <p className="mt-3 font-serif text-lg font-semibold text-ink">
                    Aucune fiche « Inconnu » superflue
                  </p>
                  <p className="mt-1 max-w-sm text-xs text-muted">
                    Toutes les fiches sans nom restantes servent de pont indispensable entre deux
                    générations.
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gold/30 bg-gold-soft/45 px-4 py-3">
                    <div className="flex items-start gap-2 text-xs text-[#5E451F]">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
                      <span>
                        Ces fiches « Inconnu » n'ont ni date, ni lieu, ni média et ne relient pas
                        un parent à un enfant.
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void runAction('del-all-unknowns', () =>
                          onDeleteUnknowns(report.uselessUnknowns.map((u) => u.person.id))
                        )
                      }
                      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-red-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-red-800 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {busyKey === 'del-all-unknowns'
                        ? 'Suppression…'
                        : `Supprimer ces ${report.uselessUnknowns.length} fiches`}
                    </button>
                  </div>

                  <ul className="divide-y divide-border/70 rounded-xl border border-border bg-paper/40">
                    {report.uselessUnknowns.map((item) => (
                      <li
                        key={item.person.id}
                        className="flex items-center justify-between gap-3 px-4 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="font-serif text-[14px] font-semibold text-ink">
                            {getDisplayName(item.person, false)}
                          </div>
                          <div className="text-[11px] text-muted">
                            {item.linksCount} lien{item.linksCount > 1 ? 's' : ''} · Aucune date ni
                            archive
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void runAction(`del:${item.person.id}`, () =>
                              onDeleteUnknowns([item.person.id])
                            )
                          }
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-red-200 bg-card px-2.5 text-[11px] font-medium text-red-700 transition-colors hover:bg-red-50 disabled:opacity-50"
                        >
                          <Trash2 className="h-3 w-3" />
                          Supprimer
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </div>

        {/* Pied de modale */}
        <div className="flex items-center justify-end border-t border-border bg-paper/50 px-6 py-3">
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            className="h-9 rounded-lg border border-border bg-card px-4 text-xs font-medium text-ink transition-colors hover:bg-paper disabled:opacity-50"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}
