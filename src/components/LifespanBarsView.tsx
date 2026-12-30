import { ArrowUpDown, CalendarClock, Landmark, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Person, Union } from '../types/genealogy';
import {
  formatLifespan,
  getDisplayName,
  getInitials,
  normalizeForSearch,
} from '../utils/formatters';

interface LifespanBarsViewProps {
  people: Person[];
  unions: Union[];
  selectedPersonId: string | null;
  onSelectPerson: (personId: string) => void;
}

type SortMode = 'birth' | 'generation' | 'lastName';

interface HistoricalEvent {
  id: string;
  label: string;
  shortLabel: string;
  startYear: number;
  endYear: number;
  color: string;
  borderColor: string;
  isPoint?: boolean;
}

const HISTORICAL_EVENTS: HistoricalEvent[] = [
  {
    id: 'franco-prussian',
    label: 'Guerre franco-prussienne (1870–1871)',
    shortLabel: '1870',
    startYear: 1870,
    endYear: 1871,
    color: 'rgba(176, 141, 87, 0.14)',
    borderColor: 'rgba(176, 141, 87, 0.45)',
  },
  {
    id: 'alsace-moselle',
    label: "Annexion de l'Alsace-Moselle (1871–1918)",
    shortLabel: 'Alsace-Moselle',
    startYear: 1871,
    endYear: 1918,
    color: 'rgba(130, 114, 90, 0.08)',
    borderColor: 'rgba(130, 114, 90, 0.25)',
  },
  {
    id: 'ww1',
    label: 'Première Guerre mondiale (1914–1918)',
    shortLabel: '1re Guerre',
    startYear: 1914,
    endYear: 1918,
    color: 'rgba(155, 77, 66, 0.13)',
    borderColor: 'rgba(155, 77, 66, 0.4)',
  },
  {
    id: 'ww2',
    label: 'Seconde Guerre mondiale (1939–1945)',
    shortLabel: '2de Guerre',
    startYear: 1939,
    endYear: 1945,
    color: 'rgba(155, 77, 66, 0.14)',
    borderColor: 'rgba(155, 77, 66, 0.45)',
  },
  {
    id: 'trente-glorieuses',
    label: 'Trente Glorieuses (1945–1975)',
    shortLabel: 'Trente Glorieuses',
    startYear: 1945,
    endYear: 1975,
    color: 'rgba(45, 90, 76, 0.075)',
    borderColor: 'rgba(45, 90, 76, 0.22)',
  },
  {
    id: 'berlin-wall',
    label: 'Chute du mur de Berlin (1989)',
    shortLabel: 'Mur de Berlin (1989)',
    startYear: 1989,
    endYear: 1989,
    color: 'rgba(176, 141, 87, 0.65)',
    borderColor: 'rgba(176, 141, 87, 0.85)',
    isPoint: true,
  },
];

function computeGenerationMap(people: Person[], unions: Union[]): Map<string, number> {
  const existing = new Set(people.map((p) => p.id));
  const parents = new Map<string, string[]>();
  for (const p of people) parents.set(p.id, []);

  for (const u of unions) {
    for (const c of u.childrenIds) {
      if (!existing.has(c)) continue;
      const list = parents.get(c) ?? [];
      if (u.partner1Id && existing.has(u.partner1Id)) list.push(u.partner1Id);
      if (u.partner2Id && existing.has(u.partner2Id)) list.push(u.partner2Id);
      parents.set(c, list);
    }
  }

  const memo = new Map<string, number>();
  const visiting = new Set<string>();

  function depth(id: string): number {
    if (memo.has(id)) return memo.get(id)!;
    if (visiting.has(id)) return 1;
    visiting.add(id);
    let best = 1;
    for (const pid of parents.get(id) ?? []) {
      best = Math.max(best, depth(pid) + 1);
    }
    visiting.delete(id);
    memo.set(id, best);
    return best;
  }

  for (const p of people) depth(p.id);
  return memo;
}

export function LifespanBarsView({
  people,
  unions,
  selectedPersonId,
  onSelectPerson,
}: LifespanBarsViewProps) {
  const currentYear = new Date().getFullYear();
  const [sortMode, setSortMode] = useState<SortMode>('birth');
  const [filterQuery, setFilterQuery] = useState('');
  const [showHistorical, setShowHistorical] = useState(true);

  const generationMap = useMemo(() => computeGenerationMap(people, unions), [people, unions]);

  const { withBirthYear, withoutBirthYear, startYear, endYear, decades } = useMemo(() => {
    const q = normalizeForSearch(filterQuery);
    const matches = (p: Person) => {
      if (!q) return true;
      return normalizeForSearch(
        [p.firstName, p.middleNames, p.lastName, p.maidenName, p.birthPlace, p.occupation]
          .filter(Boolean)
          .join(' ')
      ).includes(q);
    };

    const dated = people.filter((p) => typeof p.birthYear === 'number' && matches(p));
    const undated = people.filter((p) => typeof p.birthYear !== 'number' && matches(p));

    dated.sort((a, b) => {
      if (sortMode === 'birth') {
        return (a.birthYear ?? 9999) - (b.birthYear ?? 9999);
      }
      if (sortMode === 'generation') {
        const ga = generationMap.get(a.id) ?? 1;
        const gb = generationMap.get(b.id) ?? 1;
        if (ga !== gb) return ga - gb;
        return (a.birthYear ?? 9999) - (b.birthYear ?? 9999);
      }
      const ln = a.lastName.localeCompare(b.lastName);
      if (ln !== 0) return ln;
      return (a.birthYear ?? 9999) - (b.birthYear ?? 9999);
    });

    undated.sort((a, b) => a.lastName.localeCompare(b.lastName));

    const allYears = dated.map((p) => p.birthYear!);
    const earliestBirth = allYears.length > 0 ? Math.min(...allYears) : 1920;
    const minYear = Math.floor((earliestBirth - 8) / 10) * 10;
    const maxYear = Math.ceil((currentYear + 2) / 10) * 10;

    const dec: number[] = [];
    for (let y = minYear; y <= maxYear; y += 10) {
      dec.push(y);
    }

    return {
      withBirthYear: dated,
      withoutBirthYear: undated,
      startYear: minYear,
      endYear: maxYear,
      decades: dec,
    };
  }, [people, filterQuery, sortMode, generationMap, currentYear]);

  const span = Math.max(10, endYear - startYear);
  const pct = (year: number) => Math.max(0, Math.min(100, ((year - startYear) / span) * 100));

  const visibleEvents = useMemo(
    () =>
      HISTORICAL_EVENTS.filter((ev) => ev.endYear >= startYear && ev.startYear <= endYear),
    [startYear, endYear]
  );

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-paper pt-20 pb-24">
      {/* Barre de contrôles des barres de vie */}
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-5 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-sage/20 bg-sage-soft text-sage">
            <CalendarClock className="h-4 w-4" />
          </div>
          <div>
            <h2 className="font-serif text-base font-semibold text-ink">Barres de vie</h2>
            <p className="text-[11px] text-muted">
              {withBirthYear.length} parcours daté{withBirthYear.length > 1 ? 's' : ''} · {startYear}{' '}
              – {endYear}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Recherche */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted" />
            <input
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="Filtrer par nom ou lieu…"
              className="h-8 w-48 rounded-lg border border-border bg-card pl-8 pr-7 text-xs text-ink placeholder:text-muted/80 focus:border-sage focus:outline-none"
            />
            {filterQuery && (
              <button
                type="button"
                onClick={() => setFilterQuery('')}
                aria-label="Effacer le filtre"
                className="absolute right-2 top-2 text-muted hover:text-ink"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Tri */}
          <div className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5">
            <ArrowUpDown className="h-3.5 w-3.5 text-sage" />
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              aria-label="Trier les barres de vie"
              className="bg-transparent text-xs font-medium text-ink focus:outline-none"
            >
              <option value="birth">Chronologique (naissance)</option>
              <option value="generation">Par génération</option>
              <option value="lastName">Par nom de famille</option>
            </select>
          </div>

          {/* Toggle repères historiques */}
          <button
            type="button"
            onClick={() => setShowHistorical((prev) => !prev)}
            aria-pressed={showHistorical}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
              showHistorical
                ? 'border-gold/55 bg-gold-soft text-[#6D5025]'
                : 'border-border bg-card text-muted hover:text-ink'
            }`}
          >
            <Landmark className="h-3.5 w-3.5" />
            Repères historiques
          </button>
        </div>
      </div>

      {/* Corps scrollable des barres de vie */}
      <div className="flex-1 overflow-auto px-5 pb-4">
        <div className="mx-auto min-w-[780px] max-w-6xl overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-card)]">
          {/* En-tête : décennies & légendes historiques */}
          <div className="flex border-b border-border bg-paper/80">
            <div className="flex w-[240px] shrink-0 items-end border-r border-border px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
              Membres
            </div>
            <div className="relative flex-1 px-0 pt-2 pb-7">
              {showHistorical && visibleEvents.length > 0 && (
                <div className="relative mb-2 h-6">
                  {visibleEvents.map((ev) => {
                    const left = pct(ev.startYear);
                    const width = ev.isPoint ? 0 : Math.max(0.5, pct(ev.endYear) - left);
                    return (
                      <div
                        key={ev.id}
                        title={ev.label}
                        style={{
                          left: `${left}%`,
                          width: ev.isPoint ? 'auto' : `${width}%`,
                        }}
                        className="absolute top-0 flex items-center"
                      >
                        <span
                          className={`truncate rounded border px-1.5 py-0.5 text-[9.5px] font-medium ${
                            ev.isPoint
                              ? '-translate-x-1/2 whitespace-nowrap border-gold/50 bg-gold-soft text-[#6D5025]'
                              : 'border-border/80 bg-card/85 text-muted'
                          }`}
                        >
                          {ev.shortLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="relative h-4">
                {decades.map((decade) => (
                  <div
                    key={decade}
                    style={{ left: `${pct(decade)}%` }}
                    className="absolute top-0 -translate-x-1/2 text-[10.5px] font-medium text-muted"
                  >
                    {decade}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-[240px] right-0">
              {showHistorical &&
                visibleEvents.map((ev) => {
                  const left = pct(ev.startYear);
                  if (ev.isPoint) {
                    return (
                      <div
                        key={ev.id}
                        style={{
                          left: `${left}%`,
                          borderLeftColor: ev.borderColor,
                        }}
                        className="absolute inset-y-0 border-l-2 border-dashed"
                      />
                    );
                  }
                  const width = Math.max(0.4, pct(ev.endYear) - left);
                  return (
                    <div
                      key={ev.id}
                      style={{
                        left: `${left}%`,
                        width: `${width}%`,
                        backgroundColor: ev.color,
                        borderLeft: `1px solid ${ev.borderColor}`,
                        borderRight: `1px solid ${ev.borderColor}`,
                      }}
                      className="absolute inset-y-0"
                    />
                  );
                })}

              {decades.map((decade) => (
                <div
                  key={decade}
                  style={{ left: `${pct(decade)}%` }}
                  className="absolute inset-y-0 border-l border-border/60"
                />
              ))}

              <div
                style={{ left: `${pct(currentYear)}%` }}
                title={`Année actuelle (${currentYear})`}
                className="absolute inset-y-0 border-l border-sage/60"
              />
            </div>

            {withBirthYear.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-muted">
                Aucun membre avec une année de naissance renseignée ne correspond au filtre.
              </div>
            ) : (
              <ul className="relative divide-y divide-border/60">
                {withBirthYear.map((person) => {
                  const isSelected = person.id === selectedPersonId;
                  const bYear = person.birthYear!;
                  const endBarYear = person.isLiving
                    ? currentYear
                    : Math.max(bYear + 1, person.deathYear ?? bYear + 1);
                  const leftPct = pct(bYear);
                  const widthPct = Math.max(1.2, pct(endBarYear) - leftPct);
                  const hasUnknownDeath = !person.isLiving && !person.deathYear;

                  return (
                    <li key={person.id}>
                      <button
                        type="button"
                        onClick={() => onSelectPerson(person.id)}
                        className={`group flex w-full items-center text-left transition-colors ${
                          isSelected ? 'bg-sage-soft/55' : 'hover:bg-paper/65'
                        }`}
                      >
                        <div className="flex w-[240px] shrink-0 items-center gap-2.5 border-r border-border px-4 py-3">
                          {person.avatarUrl ? (
                            <img
                              src={person.avatarUrl}
                              alt=""
                              className="h-8 w-8 shrink-0 rounded-full border border-border object-cover"
                            />
                          ) : (
                            <div
                              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border font-serif text-[11px] font-semibold ${
                                person.isLiving
                                  ? 'border-sage/30 bg-sage-soft text-sage'
                                  : 'border-gold/35 bg-gold-soft text-[#7E6034]'
                              }`}
                            >
                              {getInitials(person)}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-serif text-[13.5px] font-semibold text-ink transition-colors group-hover:text-sage">
                              {getDisplayName(person, false)}
                            </p>
                            <p className="truncate text-[10.5px] text-muted">
                              {formatLifespan(person)}
                              {sortMode === 'generation' && (
                                <span className="ml-1 text-gold">
                                  · Gén. {generationMap.get(person.id) ?? 1}
                                </span>
                              )}
                            </p>
                          </div>
                        </div>

                        <div className="relative h-14 flex-1">
                          <div
                            style={{
                              left: `${leftPct}%`,
                              width: `${widthPct}%`,
                            }}
                            title={`${getDisplayName(person)} — ${formatLifespan(person)}${
                              person.birthPlace ? ` (${person.birthPlace})` : ''
                            }`}
                            className={`absolute top-1/2 flex h-7 -translate-y-1/2 items-center rounded-full border px-2.5 transition-all duration-200 ${
                              isSelected
                                ? 'scale-[1.01] shadow-sm ring-2 ring-sage/35'
                                : 'group-hover:shadow-sm'
                            } ${
                              person.isLiving
                                ? 'border-sage/40 bg-gradient-to-r from-sage to-sage/45 text-paper'
                                : hasUnknownDeath
                                  ? 'border-dashed border-gold/70 bg-gold-soft text-[#6D5025]'
                                  : 'border-gold/50 bg-[#E9DEC8] text-ink'
                            }`}
                          >
                            <span className="truncate text-[11px] font-medium">
                              {bYear}
                              {person.isLiving
                                ? ' – en vie'
                                : person.deathYear
                                  ? ` – ${person.deathYear} (${person.deathYear - bYear} ans)`
                                  : ' – ?'}
                            </span>
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {withoutBirthYear.length > 0 && (
          <div className="mx-auto mt-5 max-w-6xl rounded-xl border border-dashed border-border-strong bg-card/70 px-5 py-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
              Année de naissance non renseignée ({withoutBirthYear.length}) — cliquer pour compléter
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {withoutBirthYear.map((person) => (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => onSelectPerson(person.id)}
                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs transition-colors ${
                    person.id === selectedPersonId
                      ? 'border-sage bg-sage-soft font-medium text-sage'
                      : 'border-border bg-paper text-ink hover:border-sage/50 hover:bg-sage-soft/45'
                  }`}
                >
                  <span className="font-serif font-semibold">{getDisplayName(person, false)}</span>
                  {person.birthPlace && (
                    <span className="text-[11px] text-muted">· {person.birthPlace}</span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
