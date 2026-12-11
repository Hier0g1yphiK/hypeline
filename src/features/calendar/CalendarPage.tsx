import { useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Cover } from '@/components/Cover.tsx';
import { GameRow } from '@/components/GameRow.tsx';
import { ChevronLeftIcon, ChevronRightIcon, DownloadIcon } from '@/components/icons.tsx';
import { useCatalogue, useGames, useOverrides, useProfile, useSetTracked, useTracked } from '@/data/hooks.ts';
import type { Catalogue, Game, Platform, Profile, Tracked } from '@/data/types.ts';
import { StateMessage } from '@/features/timeline/TimelinePage.tsx';
import { filterGames, localToday } from '@/features/timeline/timeline.ts';
import { downloadIcs } from '@/lib/ics.ts';
import {
  addMonths,
  bucketMonth,
  lastMonthWithGames,
  monthGrid,
  monthLabel,
  parseYm,
  ymOf,
  type MonthBuckets,
  type YearMonth,
} from './calendar.ts';

type Scope = 'timeline' | 'tracked';
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MAX_IN_CELL = 3;

export function CalendarPage({ userId }: { userId: string }) {
  const games = useGames();
  const catalogue = useCatalogue();
  const profile = useProfile(userId);
  const overrides = useOverrides(userId);
  const tracked = useTracked(userId);

  const error = games.error ?? catalogue.error ?? profile.error;
  if (error) return <StateMessage title="Couldn't load the calendar" body={error.message} />;
  if (!games.data || !catalogue.data || !profile.data || !overrides.data || !tracked.data) return <CalendarSkeleton />;

  return (
    <Calendar
      userId={userId}
      games={games.data}
      catalogue={catalogue.data}
      profile={profile.data}
      overrides={overrides.data}
      tracked={tracked.data}
    />
  );
}

function Calendar({
  userId,
  games,
  catalogue,
  profile,
  overrides,
  tracked,
}: {
  userId: string;
  games: Game[];
  catalogue: Catalogue;
  profile: Profile;
  overrides: Map<number, 'pin' | 'hide'>;
  tracked: Tracked;
}) {
  const setTracked = useSetTracked(userId);
  const [params, setParams] = useSearchParams();
  const [scope, setScope] = useState<Scope>('timeline');
  const [downloadNote, setDownloadNote] = useState<string | null>(null);

  const today = localToday();
  const thisMonth = ymOf(today);
  const ym = parseYm(params.get('m')) ?? thisMonth;
  const monthStart = `${ym}-01`;

  // Same filters as the timeline (favourite genres, platforms, hype tier, pin/hide).
  // Games from earlier in the current month stay visible: a calendar shows the whole month.
  const pool = useMemo(() => {
    if (scope === 'tracked') return games.filter((g) => tracked.has(g.id));
    const genreIds = profile.favorite_genre_ids.length ? new Set(profile.favorite_genre_ids) : null;
    const platformIds = profile.platform_ids.length ? new Set(profile.platform_ids) : null;
    return filterGames(games, {
      tier: profile.hype_tier,
      genreIds,
      platformIds,
      overrides,
      today: today < monthStart ? today : `${thisMonth}-01`,
    });
  }, [scope, games, tracked, profile, overrides, today, monthStart, thisMonth]);

  const lastMonth = useMemo(() => lastMonthWithGames(pool), [pool]);
  const buckets = useMemo(() => bucketMonth(pool, ym), [pool, ym]);
  const weeks = useMemo(() => monthGrid(ym), [ym]);
  const platforms = useMemo(() => new Map(catalogue.platforms.map((p) => [p.id, p])), [catalogue]);
  const { month, year } = monthLabel(ym);

  const go = (target: YearMonth) => {
    setParams(target === thisMonth ? {} : { m: target }, { replace: true });
  };
  const canPrev = ym > thisMonth;
  const canNext = !lastMonth || ym < lastMonth || ym < addMonths(thisMonth, 1);
  const toggle = (gameId: number, t: boolean) => setTracked.mutate({ gameId, tracked: t });

  const onDownload = async () => {
    const trackedGames = games.filter((g) => tracked.has(g.id));
    const n = await downloadIcs(trackedGames, catalogue, 'Hypeline: tracked releases');
    if (n === null) return; // cancelled
    setDownloadNote(
      n === 0
        ? 'None of your tracked games has an exact date yet, so the file is empty.'
        : `Saved ${n} release${n === 1 ? '' : 's'} with exact dates. Open the file to add them to your calendar.`,
    );
  };

  const dayCount = [...buckets.byDay.values()].reduce((n, l) => n + l.length, 0);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-16 pt-6 sm:px-6">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
          {month} <span className="text-ink-faint">{year}</span>
        </h1>
        <div className="flex items-center gap-1">
          <NavButton label="Previous month" disabled={!canPrev} onClick={() => go(addMonths(ym, -1))}>
            <ChevronLeftIcon width={18} height={18} />
          </NavButton>
          <NavButton label="Next month" disabled={!canNext} onClick={() => go(addMonths(ym, 1))}>
            <ChevronRightIcon width={18} height={18} />
          </NavButton>
          {ym !== thisMonth && (
            <button type="button" onClick={() => go(thisMonth)} className="ml-1 rounded-lg border border-line px-3 py-1.5 text-sm text-ink-muted hover:text-ink">
              Today
            </button>
          )}
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-line bg-surface/60 p-1" role="radiogroup" aria-label="Show">
            {(['timeline', 'tracked'] as const).map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={scope === s}
                onClick={() => setScope(s)}
                className={`rounded-lg px-3 py-1.5 text-sm transition-colors ${scope === s ? 'bg-accent/20 text-ink' : 'text-ink-muted hover:text-ink'}`}
              >
                {s === 'timeline' ? 'My timeline' : `Tracked (${tracked.size})`}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onDownload}
            disabled={tracked.size === 0}
            title={tracked.size === 0 ? 'Track some games first' : 'Download your tracked releases as an .ics file'}
            className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-2 text-sm text-ink-muted hover:border-line-strong hover:text-ink disabled:opacity-50"
          >
            <DownloadIcon width={16} height={16} /> .ics
          </button>
        </div>
      </div>
      {downloadNote && (
        <p className="mt-3 text-sm text-ink-muted" role="status">
          {downloadNote} <Link to="/settings#calendar" className="text-accent-soft hover:underline">Subscribe instead</Link> to keep dates in sync.
        </p>
      )}

      {/* Grid */}
      <div className="mt-5 overflow-hidden rounded-2xl border border-line bg-surface/40">
        <div className="grid grid-cols-7 border-b border-line bg-surface/70 text-center text-[11px] font-medium uppercase tracking-wider text-ink-faint">
          {WEEKDAYS.map((d) => (
            <div key={d} className="py-2">
              <span className="sm:hidden">{d[0]}</span>
              <span className="hidden sm:inline">{d}</span>
            </div>
          ))}
        </div>
        {weeks.map((week) => (
          <div key={week[0]!.iso} className="grid grid-cols-7 border-b border-line last:border-b-0">
            {week.map((day) => (
              <DayCell
                key={day.iso}
                iso={day.iso}
                day={day.day}
                inMonth={day.inMonth}
                isToday={day.iso === today}
                isPast={day.iso < today}
                games={day.inMonth ? buckets.byDay.get(day.iso) ?? [] : []}
                tracked={tracked}
              />
            ))}
          </div>
        ))}
      </div>

      {/* Agenda */}
      <Agenda
        buckets={buckets}
        month={month}
        dayCount={dayCount}
        platforms={platforms}
        tracked={tracked}
        onToggleTrack={toggle}
        scope={scope}
      />
    </div>
  );
}

function NavButton({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-9 place-items-center rounded-lg border border-line text-ink-muted hover:border-line-strong hover:text-ink disabled:pointer-events-none disabled:opacity-30"
    >
      {children}
    </button>
  );
}

const scrollToDay = (iso: string) =>
  document.getElementById(`day-${iso}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

function DayCell({
  iso,
  day,
  inMonth,
  isToday,
  isPast,
  games,
  tracked,
}: {
  iso: string;
  day: number;
  inMonth: boolean;
  isToday: boolean;
  isPast: boolean;
  games: Game[];
  tracked: Tracked;
}) {
  const extra = games.length - MAX_IN_CELL;
  const dayNumber = (
    <span
      className={`grid size-6 place-items-center rounded-full text-xs tabular-nums ${
        isToday ? 'bg-accent font-semibold text-white' : inMonth ? (isPast ? 'text-ink-faint' : 'text-ink-muted') : 'text-ink-faint/40'
      }`}
    >
      {day}
    </span>
  );

  return (
    <div className={`min-h-16 border-r border-line p-1 last:border-r-0 sm:min-h-28 sm:p-1.5 ${inMonth ? '' : 'bg-void/40'} ${games.length ? 'bg-accent/[0.04]' : ''}`}>
      {/* Mobile: compact thumbnails; tapping jumps to the day in the agenda. */}
      <button
        type="button"
        disabled={!games.length}
        onClick={() => scrollToDay(iso)}
        aria-label={games.length ? `${games.length} release${games.length === 1 ? '' : 's'} on ${iso}` : undefined}
        className="flex w-full flex-col items-center gap-1 sm:hidden"
      >
        {dayNumber}
        {games.length > 0 && (
          <span className="flex -space-x-2">
            {games.slice(0, 2).map((g) => (
              <Cover
                key={g.id}
                imageId={g.cover_image_id}
                name={g.name}
                className={`aspect-[3/4] w-5 rounded-sm ring-1 ${tracked.has(g.id) ? 'ring-amber-300' : 'ring-void'}`}
              />
            ))}
          </span>
        )}
        {games.length > 2 && <span className="text-[10px] leading-none text-ink-muted">+{games.length - 2}</span>}
      </button>

      {/* Desktop: names, linking straight to the game. */}
      <div className="hidden sm:block">
        {dayNumber}
        <ul className="mt-1 space-y-1">
          {games.slice(0, MAX_IN_CELL).map((g) => (
            <li key={g.id}>
              <Link
                to={`/game/${g.id}`}
                title={g.name}
                className={`flex items-center gap-1.5 rounded-md p-0.5 pr-1.5 text-xs hover:bg-surface-2 ${tracked.has(g.id) ? 'text-amber-200' : 'text-ink'}`}
              >
                <Cover imageId={g.cover_image_id} name={g.name} className={`aspect-[3/4] w-5 shrink-0 rounded-sm ${tracked.has(g.id) ? 'ring-1 ring-amber-300' : ''}`} />
                <span className="truncate">{g.name}</span>
              </Link>
            </li>
          ))}
        </ul>
        {extra > 0 && (
          <button type="button" onClick={() => scrollToDay(iso)} className="mt-0.5 px-1 text-[11px] text-accent-soft hover:underline">
            +{extra} more
          </button>
        )}
      </div>
    </div>
  );
}

const DAY_HEADING = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
};

function Agenda({
  buckets,
  month,
  dayCount,
  platforms,
  tracked,
  onToggleTrack,
  scope,
}: {
  buckets: MonthBuckets;
  month: string;
  dayCount: number;
  platforms: Map<number, Platform>;
  tracked: Tracked;
  onToggleTrack: (id: number, t: boolean) => void;
  scope: Scope;
}) {
  const days = [...buckets.byDay.entries()].sort(([a], [b]) => a.localeCompare(b));
  const empty = days.length === 0 && buckets.month.length === 0 && buckets.quarter.length === 0;

  if (empty) {
    return (
      <p className="mt-8 text-center text-sm text-ink-muted">
        {scope === 'tracked' ? `None of your tracked games is due in ${month}.` : `Nothing on your timeline is due in ${month}.`}
      </p>
    );
  }

  const list = (games: Game[], showDate: boolean) => (
    <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface/50">
      {games.map((g) => (
        <GameRow key={g.id} game={g} platforms={platforms} tracked={tracked.has(g.id)} onToggleTrack={onToggleTrack} showDate={showDate} />
      ))}
    </ul>
  );

  return (
    <div className="mt-10 grid gap-10 lg:grid-cols-2">
      <section aria-labelledby="agenda-days">
        <h2 id="agenda-days" className="font-display text-base font-semibold">
          Release days <span className="font-normal text-ink-faint">· {dayCount}</span>
        </h2>
        {days.length === 0 ? (
          <p className="mt-3 text-sm text-ink-muted">No exact release dates this month.</p>
        ) : (
          <div className="mt-3 space-y-5">
            {days.map(([iso, games]) => (
              <div key={iso} id={`day-${iso}`} className="scroll-mt-[calc(var(--header-h)+1rem)]">
                <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-ink-faint">{DAY_HEADING(iso)}</h3>
                {list(games, false)}
              </div>
            ))}
          </div>
        )}
      </section>

      {(buckets.month.length > 0 || buckets.quarter.length > 0) && (
        <section aria-labelledby="agenda-vague" className="space-y-6">
          <h2 id="agenda-vague" className="sr-only">No exact date yet</h2>
          {buckets.month.length > 0 && (
            <div>
              <h3 className="font-display text-base font-semibold">Sometime in {month}</h3>
              <p className="mb-3 text-xs text-ink-faint">Month announced, day not yet.</p>
              {list(buckets.month, false)}
            </div>
          )}
          {buckets.quarter.length > 0 && (
            <div>
              <h3 className="font-display text-base font-semibold">Sometime in {buckets.quarterLabel}</h3>
              <p className="mb-3 text-xs text-ink-faint">Only the quarter is known. Listed in each of its months.</p>
              {list(buckets.quarter, false)}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function CalendarSkeleton() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-6 sm:px-6" aria-busy="true">
      <div className="h-8 w-56 animate-pulse rounded bg-surface-2" />
      <div className="mt-5 h-[28rem] animate-pulse rounded-2xl bg-surface" />
    </div>
  );
}
