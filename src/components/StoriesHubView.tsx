import { ArrowRight, BookOpen, Sparkles } from 'lucide-react';
import { useMemo } from 'react';
import type { Person, Union } from '../types/genealogy';
import { formatLifespan, getDisplayName, getInitials } from '../utils/formatters';
import { computeRelationship } from '../utils/relationship';

interface StoriesHubViewProps {
  people: Person[];
  unions: Union[];
  focusPersonId: string | null;
  onOpenLineagePicker: () => void;
  onOpenLineageStory: (fromId: string, toId: string) => void;
  onSelectPerson: (personId: string) => void;
}

export function StoriesHubView({
  people,
  unions,
  focusPersonId,
  onOpenLineagePicker,
  onOpenLineageStory,
  onSelectPerson,
}: StoriesHubViewProps) {
  const focusPerson = useMemo(
    () => (focusPersonId ? people.find((p) => p.id === focusPersonId) ?? null : null),
    [people, focusPersonId]
  );

  // Ancêtres directs les plus éloignés pour proposer des récits immédiats
  const suggestedLineages = useMemo(() => {
    if (!focusPersonId) return [];
    const results: { person: Person; label: string; depth: number }[] = [];
    for (const p of people) {
      if (p.id === focusPersonId) continue;
      const rel = computeRelationship(focusPersonId, p.id, people, unions);
      if (rel && rel.isDirectLineage && rel.generationsDiff <= -2) {
        results.push({
          person: p,
          label: rel.label,
          depth: Math.abs(rel.generationsDiff),
        });
      }
    }
    return results.sort((a, b) => b.depth - a.depth).slice(0, 6);
  }, [focusPersonId, people, unions]);

  const writtenBiographies = useMemo(
    () =>
      people
        .filter((p) => Boolean(p.aiStory?.trim()))
        .sort((a, b) => (a.birthYear ?? 9999) - (b.birthYear ?? 9999)),
    [people]
  );

  return (
    <div className="h-full w-full overflow-y-auto bg-paper px-6 pb-24 pt-20 sm:px-10">
      <div className="mx-auto max-w-5xl space-y-8">
        {/* En-tête + CTA */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
          <div>
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-gold">
              Édition familiale
            </p>
            <h2 className="mt-1 font-serif text-3xl font-medium tracking-tight text-ink">
              Récits &amp; biographies
            </h2>
            <p className="mt-1 text-xs text-muted">
              Composez des livrets de lignée illustrés ou parcourez les histoires déjà rédigées.
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenLineagePicker}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-ink px-5 text-xs font-medium text-paper shadow-xs transition-colors hover:bg-sage"
          >
            <BookOpen className="h-3.5 w-3.5" />
            Composer un récit (A → B)
          </button>
        </div>

        {/* Lignes directes suggérées */}
        {focusPerson && suggestedLineages.length > 0 && (
          <section className="space-y-3">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.13em] text-muted">
              Lignées directes depuis {focusPerson.firstName}
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {suggestedLineages.map(({ person, label, depth }) => (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => onOpenLineageStory(focusPerson.id, person.id)}
                  className="group flex flex-col rounded-2xl border border-border bg-card p-4 text-left shadow-[var(--shadow-card)] transition-all hover:border-sage/45 hover:shadow-[var(--shadow-card-hover)]"
                >
                  <div className="flex items-center justify-between gap-2 text-[10.5px] font-medium text-gold">
                    <span>{depth + 1} chapitres</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </div>
                  <p className="mt-1.5 font-serif text-[17px] font-medium leading-snug text-ink">
                    {getDisplayName(person, false)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted">
                    {label} · {formatLifespan(person)}
                  </p>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Biographies IA déjà rédigées */}
        <section className="space-y-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.13em] text-muted">
            Biographies sauvegardées ({writtenBiographies.length})
          </h3>

          {writtenBiographies.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border-strong bg-card/70 px-6 py-12 text-center">
              <Sparkles className="h-7 w-7 text-gold/80" />
              <p className="mt-3 font-serif text-xl text-ink">Aucune biographie rédigée</p>
              <p className="mt-1 max-w-sm text-xs text-muted">
                Ouvrez la fiche d’un ancêtre dans l’Arbre et cliquez sur « Rédiger son histoire
                avec l’IA ».
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {writtenBiographies.map((person) => (
                <article
                  key={person.id}
                  onClick={() => onSelectPerson(person.id)}
                  className="cursor-pointer rounded-2xl border border-border bg-card p-5 shadow-[var(--shadow-card)] transition-all hover:border-gold/50 hover:shadow-[var(--shadow-card-hover)]"
                >
                  <div className="flex items-center gap-3">
                    {person.avatarUrl ? (
                      <img
                        src={person.avatarUrl}
                        alt=""
                        className="h-10 w-10 rounded-full border border-border object-cover"
                      />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-full border border-gold/30 bg-gold-soft font-serif text-sm font-semibold text-[#7E6034]">
                        {getInitials(person)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h4 className="truncate font-serif text-[17px] font-medium text-ink">
                        {getDisplayName(person, false)}
                      </h4>
                      <p className="text-[11px] text-sage">{formatLifespan(person)}</p>
                    </div>
                  </div>
                  <p className="mt-3 line-clamp-3 border-l-2 border-gold/70 pl-3 font-serif text-[13.5px] leading-relaxed text-ink/85">
                    {person.aiStory}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
