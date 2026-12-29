import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchClues, recordStat } from '../api/client';
import { ALL_TOPICS } from '../types';
import type { ClueDto } from '../types';
import FlashCard from './FlashCard';
import Timer from './Timer';
import './StudyMode.css';

const TIMER_SECONDS       = 15;
const FINAL_JEOPARDY_SECONDS = 40; // ~10 s for the host to read + the show's 30 s
const REFETCH_THRESHOLD   = 5; // fetch more clues when queue falls below this

function timerFor(clue: ClueDto): number {
  return clue.round === 'FJ' ? FINAL_JEOPARDY_SECONDS : TIMER_SECONDS;
}

interface Props {
  topic: string;
  fromDate: string | null;
  onExit: () => void;
}

export default function StudyMode({ topic, fromDate, onExit }: Props) {
  const [queue, setQueue]       = useState<ClueDto[]>([]);
  const [current, setCurrent]   = useState<ClueDto | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [timedOut, setTimedOut] = useState(false); // ran out of time: already counted as a miss
  const [seconds, setSeconds]   = useState(TIMER_SECONDS);
  const [streak, setStreak]     = useState({ pass: 0, fail: 0 });
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState<string | null>(null);
  const [trackStats, setTrackStats]         = useState(false);
  const [paused, setPaused]                 = useState(false);
  const [noFlipTransition, setNoFlipTransition] = useState(false);

  const timerRef  = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoFired = useRef(false); // prevents double-recording on auto-fail

  // Time the current clue has been on screen, not counting pauses
  const activeMs     = useRef(0);
  const runningSince = useRef<number | null>(null);

  const responseMs = useCallback(() => Math.round(
    activeMs.current + (runningSince.current === null ? 0 : performance.now() - runningSince.current)
  ), []);

  // ── Load clues ────────────────────────────────────────────────────────

  const loadClues = useCallback(async () => {
    const clues = await fetchClues(topic, fromDate);
    setQueue((prev) => [...prev, ...clues]);
  }, [topic, fromDate]);

  useEffect(() => {
    loadClues()
      .then(() => setLoading(false))
      .catch(() => {
        setError('Could not load clues. Is ClueApi running?');
        setLoading(false);
      });
  }, [loadClues]);

  // ── Advance to next clue ──────────────────────────────────────────────

  const advance = useCallback((incoming: ClueDto[]) => {
    const [next, ...rest] = incoming;
    setCurrent(next ?? null);
    setQueue(rest);
    setRevealed(false);
    setTimedOut(false);
    setNoFlipTransition(true);
    setSeconds(next ? timerFor(next) : TIMER_SECONDS);
    setPaused(false);
    autoFired.current = false;
    activeMs.current = 0;

    if (rest.length < REFETCH_THRESHOLD) {
      fetchClues(topic, fromDate).then((more) =>
        setQueue((prev) => [...prev, ...more])
      );
    }
  }, [topic, fromDate]);

  // Kick off first card once queue is populated
  useEffect(() => {
    if (!loading && queue.length > 0 && current === null) {
      advance(queue);
    }
  }, [loading, queue, current, advance]);

  // ── Countdown timer ───────────────────────────────────────────────────

  useEffect(() => {
    if (revealed || current === null || paused) return;

    runningSince.current = performance.now();
    timerRef.current = setInterval(() => {
      setSeconds((s) => {
        if (s <= 1) {
          clearInterval(timerRef.current!);
          if (!autoFired.current) {
            autoFired.current = true;
            if (trackStats) recordStat(current, false, responseMs());
            setStreak((st) => ({ ...st, fail: st.fail + 1 }));
            setTimedOut(true);
            setRevealed(true);
          }
          return 0;
        }
        return s - 1;
      });
    }, 1000);

    return () => {
      clearInterval(timerRef.current!);
      activeMs.current = responseMs();
      runningSince.current = null;
    };
  }, [current, revealed, topic, trackStats, paused, responseMs]);

  // Clear the no-transition flag after one frame so future reveals still animate
  useEffect(() => {
    if (!noFlipTransition) return;
    const id = requestAnimationFrame(() => setNoFlipTransition(false));
    return () => cancelAnimationFrame(id);
  }, [noFlipTransition]);

  // ── User interactions ─────────────────────────────────────────────────

  function handleReveal() {
    clearInterval(timerRef.current!);
    setRevealed(true);
  }

  function handleGrade(passed: boolean) {
    if (current && trackStats) recordStat(current, passed, responseMs());
    setStreak((st) => ({
      pass: passed ? st.pass + 1 : st.pass,
      fail: passed ? st.fail : st.fail + 1,
    }));
    advance([...queue]);
  }

  // ── Render ────────────────────────────────────────────────────────────

  if (loading) {
    return <p className="loading-msg">Loading clues…</p>;
  }

  if (error) {
    return (
      <div className="loading-msg" style={{ flexDirection: 'column', gap: '1rem' }}>
        <p className="error">{error}</p>
        <button className="btn-ghost" onClick={onExit}>← Back to Topics</button>
      </div>
    );
  }

  if (current === null) {
    const label = topic === ALL_TOPICS ? 'All Topics' : topic;
    return (
      <div className="loading-msg" style={{ flexDirection: 'column', gap: '1rem' }}>
        <p style={{ color: 'var(--text-dim)' }}>
          No clues found for <strong style={{ color: 'var(--gold)' }}>{label}</strong>
          {fromDate && ' in this era'}.
        </p>
        <button className="btn-ghost" onClick={onExit}>← Back to Topics</button>
      </div>
    );
  }

  const totalSeconds = timerFor(current);
  const total = streak.pass + streak.fail;
  const pct   = total === 0 ? 0 : Math.round((streak.pass / total) * 100);

  return (
    <div className="study-mode">

      <header className="study-header">
        <button className="btn-ghost" onClick={onExit}>← Topics</button>
        {!revealed && (
          <button className="btn-ghost btn-pause" onClick={() => setPaused((p) => !p)}>
            {paused ? '▶ Resume' : '⏸ Pause'}
          </button>
        )}
        <h2 className="study-topic">
          {topic === ALL_TOPICS ? 'All Topics' : topic}
        </h2>
        <div className="header-right">
          <label className="track-toggle" title="Record pass/fail results to the database">
            <input
              type="checkbox"
              checked={trackStats}
              onChange={(e) => setTrackStats(e.target.checked)}
            />
            <span className={`track-label ${trackStats ? 'track-on' : 'track-off'}`}>
              {trackStats ? 'Tracking' : 'Practice'}
            </span>
          </label>
          <span className="study-score">
            {streak.pass}/{total} &nbsp;
            <span className={pct >= 70 ? 'score-good' : pct >= 40 ? 'score-mid' : 'score-bad'}>
              {total > 0 ? `${pct}%` : '—'}
            </span>
          </span>
        </div>
      </header>

      <div className="study-body">
        {!revealed && (
          paused
            ? <span className="paused-indicator">PAUSED</span>
            : <Timer seconds={seconds} total={totalSeconds} />
        )}

        <FlashCard
          clue={current}
          revealed={revealed}
          onReveal={handleReveal}
          noFlipTransition={noFlipTransition}
        />

        {revealed && timedOut && (
          <div className="grade-buttons">
            <span className="timeout-note">Time's up: counted as a miss</span>
            <button className="btn-next" onClick={() => advance([...queue])}>
              Next clue &nbsp;→
            </button>
          </div>
        )}

        {revealed && !timedOut && (
          <div className="grade-buttons">
            <button className="btn-fail" onClick={() => handleGrade(false)}>
              ✗ &nbsp;Miss
            </button>
            <button className="btn-pass" onClick={() => handleGrade(true)}>
              ✓ &nbsp;Got it
            </button>
          </div>
        )}
      </div>

    </div>
  );
}
