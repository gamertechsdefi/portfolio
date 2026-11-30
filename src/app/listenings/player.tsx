"use client";

import { useEffect, useRef, useState } from "react";
import type { Chant } from "@/lib/chants";

type Repeat = "off" | "all" | "one";
const STORAGE_KEY = "listenings:v1";

/** How many times to reconnect a track before calling it unavailable. */
const MAX_RETRIES = 4;
/** Playing but no progress for this long → reconnect. */
const STALL_MS = 15_000;

function fmt(s: number) {
  if (!Number.isFinite(s) || s < 0) return "0:00";
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, "0")}`;
}

export function ChantPlayer({ chants }: { chants: Chant[] }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  /** true while the listener wants sound (cleared only by an explicit pause) */
  const autoplay = useRef(false);
  const resumeAt = useRef(0);
  /** last real playback position on this track (survives a reload) */
  const lastPos = useRef(0);
  /** longest duration reported for this track; a stream cut short shrinks it */
  const maxDuration = useRef(0);
  const retry = useRef({ key: "", count: 0, at: -1 });
  const retryTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stallTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const trackKey = useRef("");
  const failedRef = useRef<Set<string>>(new Set());

  const [ready, setReady] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<Repeat>("all");
  const [query, setQuery] = useState("");
  const [failed, setFailed] = useState<Set<string>>(() => new Set());

  const current = chants[index];

  /* restore last session (per-browser convenience only). The <audio> gets no
     src until this has run, so the saved position lands on the right track. */
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
      if (saved) {
        const i = chants.findIndex((c) => c.key === saved.key);
        if (i >= 0) {
          setIndex(i);
          resumeAt.current = Number(saved.time) || 0;
        }
        if (typeof saved.volume === "number") setVolume(saved.volume);
        if (typeof saved.shuffle === "boolean") setShuffle(saved.shuffle);
        if (["off", "all", "one"].includes(saved.repeat))
          setRepeat(saved.repeat);
      }
    } catch {}
    setReady(true);
  }, [chants]);

  useEffect(() => {
    if (!current || !ready) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          key: current.key,
          time: Math.floor(time),
          volume,
          shuffle,
          repeat,
        }),
      );
    } catch {}
  }, [current, ready, time, volume, shuffle, repeat]);

  /* keep the element in sync with state */
  useEffect(() => {
    const a = audioRef.current;
    if (a) a.volume = volume;
  }, [volume]);

  useEffect(() => {
    const a = audioRef.current;
    if (a) a.muted = muted;
  }, [muted]);

  useEffect(() => {
    const a = audioRef.current;
    if (a) a.loop = repeat === "one";
  }, [repeat]);

  /* track change: load, and play if the change came from a user action */
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on track change only
  useEffect(() => {
    const a = audioRef.current;
    if (!a || !current || !ready) return;
    trackKey.current = current.key;
    clearTimers();
    lastPos.current = 0;
    maxDuration.current = 0;
    retry.current = { key: current.key, count: 0, at: -1 };
    setReconnecting(false);
    setTime(0);
    setDuration(0);
    setBuffered(0);
    if (autoplay.current) {
      a.play().catch(() => setPlaying(false));
    }
  }, [current?.url, ready]);

  useEffect(
    () => () => {
      clearTimeout(retryTimer.current);
      clearTimeout(stallTimer.current);
    },
    [],
  );

  function clearTimers() {
    clearTimeout(retryTimer.current);
    clearTimeout(stallTimer.current);
  }

  function setFailedKey(key: string, broken: boolean) {
    const s = new Set(failedRef.current);
    if (broken) s.add(key);
    else s.delete(key);
    failedRef.current = s;
    setFailed(s);
  }

  /** Next playable track in `dir`, skipping ones that failed; `index` if none. */
  function pickNext(dir: 1 | -1) {
    const n = chants.length;
    const ok = (i: number) =>
      i !== index && !failedRef.current.has(chants[i].key);
    if (shuffle) {
      const pool = chants.map((_, i) => i).filter(ok);
      return pool.length
        ? pool[Math.floor(Math.random() * pool.length)]
        : index;
    }
    for (let s = 1; s < n; s++) {
      const i = (index + dir * s + n) % n;
      if (ok(i)) return i;
    }
    return index;
  }

  function playAt(i: number) {
    autoplay.current = true;
    resumeAt.current = 0;
    const chant = chants[i];
    if (chant && failedRef.current.has(chant.key)) {
      // the listener asked for it explicitly: give it a fresh try
      setFailedKey(chant.key, false);
    }
    if (i === index) {
      const a = audioRef.current;
      if (!a) return;
      retry.current = { key: chant?.key ?? "", count: 0, at: -1 };
      if (a.error) a.load();
      else a.currentTime = 0;
      a.play().catch(() => {});
    } else {
      setIndex(i);
    }
  }

  function play() {
    const a = audioRef.current;
    if (!a) return;
    autoplay.current = true;
    if (a.error || (current && failedRef.current.has(current.key))) {
      // the track errored earlier; reload it where we left off
      if (current) setFailedKey(current.key, false);
      retry.current = { key: current?.key ?? "", count: 0, at: -1 };
      resumeAt.current = lastPos.current;
      a.load();
    }
    a.play().catch(() => setPlaying(false));
  }

  function pause() {
    autoplay.current = false;
    clearTimers();
    setReconnecting(false);
    audioRef.current?.pause();
  }

  function toggle() {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) play();
    else pause();
  }

  /**
   * Reload the current track and carry on from where it stopped, with
   * exponential backoff. Large files over a flaky connection drop out now and
   * then; that shouldn't count as the track being broken. Returns false once
   * retries are used up.
   */
  function recover(reason: "error" | "ended" | "stall") {
    const a = audioRef.current;
    if (!a || !current) return false;
    const key = current.key;
    const pos = Math.max(a.currentTime || 0, lastPos.current);
    const r =
      retry.current.key === key ? retry.current : { key, count: 0, at: -1 };
    if (r.count >= MAX_RETRIES) return false;
    // ended again at the same spot after a reload: that's the real end
    if (reason === "ended" && r.count > 0 && Math.abs(pos - r.at) < 5)
      return false;

    setReconnecting(true);
    clearTimers();

    const run = () => {
      if (trackKey.current !== key || audioRef.current !== a) return;
      resumeAt.current = pos;
      a.load();
      if (autoplay.current) a.play().catch(() => {});
    };

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      // offline: don't burn retries, just wait for the connection
      window.addEventListener("online", run, { once: true });
      return true;
    }

    retry.current = { key, count: r.count + 1, at: pos };
    retryTimer.current = setTimeout(run, 1000 * 2 ** r.count); // 1s, 2s, 4s, 8s
    return true;
  }

  /** Give up on the current track and move on (if the listener wants sound). */
  function giveUp() {
    if (!current) return;
    clearTimers();
    setReconnecting(false);
    setLoading(false);
    setFailedKey(current.key, true);
    if (!autoplay.current) return;
    const n = pickNext(1);
    if (n === index) {
      autoplay.current = false;
      setPlaying(false);
    } else {
      playAt(n);
    }
  }

  function watchForStall() {
    const a = audioRef.current;
    clearTimeout(stallTimer.current);
    if (!a || a.paused || !autoplay.current) return;
    const at = a.currentTime;
    stallTimer.current = setTimeout(() => {
      if (
        autoplay.current &&
        !a.paused &&
        a.readyState < HTMLMediaElement.HAVE_FUTURE_DATA &&
        Math.abs(a.currentTime - at) < 0.5
      ) {
        if (!recover("stall")) giveUp();
      }
    }, STALL_MS);
  }

  const next = () => playAt(pickNext(1));
  const prev = () => {
    const a = audioRef.current;
    // standard behaviour: restart the track if we're more than 3s in
    if (a && a.currentTime > 3) {
      a.currentTime = 0;
      return;
    }
    playAt(pickNext(-1));
  };

  function seek(t: number) {
    const a = audioRef.current;
    if (!a || !Number.isFinite(t)) return;
    a.currentTime = Math.max(0, Math.min(t, a.duration || t));
    setTime(a.currentTime);
  }

  function onEnded() {
    const a = audioRef.current;
    // A dropped connection can make the browser think the file is over.
    // If we stopped well short of the real length, reconnect and resume.
    const pos = Math.max(a?.currentTime ?? 0, lastPos.current);
    if (maxDuration.current - pos > 5 && recover("ended")) return;

    clearTimers();
    setReconnecting(false);
    const isLast = !shuffle && index === chants.length - 1;
    if (repeat === "off" && isLast) {
      autoplay.current = false;
      setPlaying(false);
      return;
    }
    next();
  }

  function onError(e: React.SyntheticEvent<HTMLAudioElement>) {
    const err = e.currentTarget.error;
    if (!current || !err || err.code === MediaError.MEDIA_ERR_ABORTED) return;
    setLoading(false);
    // Network drops, throttled requests (r2.dev is rate-limited) and the odd
    // decode hiccup are usually transient: retry before marking it broken.
    if (recover("error")) return;
    giveUp();
  }

  /* keyboard shortcuts */
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [contenteditable]")) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const a = audioRef.current;
      if (!a) return;
      switch (e.key) {
        case " ":
        case "k":
          e.preventDefault();
          toggle();
          break;
        case "ArrowRight":
          e.preventDefault();
          if (e.shiftKey) next();
          else seek(a.currentTime + 10);
          break;
        case "ArrowLeft":
          e.preventDefault();
          if (e.shiftKey) prev();
          else seek(a.currentTime - 10);
          break;
        case "m":
          setMuted((m) => !m);
          break;
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /* lock-screen / headset controls */
  useEffect(() => {
    if (!("mediaSession" in navigator) || !current) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: current.title,
      artist: "Listenings",
      album: "Chants",
    });
    const ms = navigator.mediaSession;
    ms.setActionHandler("play", play);
    ms.setActionHandler("pause", pause);
    ms.setActionHandler("nexttrack", next);
    ms.setActionHandler("previoustrack", prev);
    ms.setActionHandler(
      "seekto",
      (d) => d.seekTime != null && seek(d.seekTime),
    );
  });

  if (chants.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-neutral-300 px-4 py-8 text-center text-neutral-500">
        No chants found yet. Check back soon.
      </p>
    );
  }

  const progress = duration ? (time / duration) * 100 : 0;
  const bufferedPct = duration ? (buffered / duration) * 100 : 0;
  const q = query.trim().toLowerCase();
  const visible = chants
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => !q || c.title.toLowerCase().includes(q));

  return (
    <div className="space-y-6">
      {/* biome-ignore lint/a11y/useMediaCaption: music, no spoken captions */}
      <audio
        ref={audioRef}
        src={ready ? current?.url : undefined}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => {
          setPlaying(false);
          clearTimeout(stallTimer.current);
        }}
        onWaiting={() => {
          setLoading(true);
          watchForStall();
        }}
        onStalled={watchForStall}
        onPlaying={() => {
          setLoading(false);
          setReconnecting(false);
          clearTimeout(stallTimer.current);
        }}
        onCanPlay={() => setLoading(false)}
        onLoadedMetadata={(e) => {
          const a = e.currentTarget;
          setDuration(a.duration);
          if (Number.isFinite(a.duration))
            maxDuration.current = Math.max(maxDuration.current, a.duration);
          if (resumeAt.current > 0 && resumeAt.current < a.duration - 2) {
            a.currentTime = resumeAt.current;
            setTime(resumeAt.current);
          }
          resumeAt.current = 0;
        }}
        onDurationChange={(e) => {
          const d = e.currentTarget.duration;
          setDuration(d);
          if (Number.isFinite(d))
            maxDuration.current = Math.max(maxDuration.current, d);
        }}
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime;
          setTime(t);
          // ignore the 0 reported right after a reload, before we seek back
          if (resumeAt.current === 0) lastPos.current = t;
          // playing smoothly again: give future glitches a full set of retries
          const r = retry.current;
          if (r.count > 0 && t > r.at + 30) {
            retry.current = { ...r, count: 0, at: -1 };
          }
        }}
        onProgress={(e) => {
          const b = e.currentTarget.buffered;
          if (b.length) setBuffered(b.end(b.length - 1));
        }}
        onEnded={onEnded}
        onError={onError}
      />

      {/* now playing */}
      <section
        aria-label="Now playing"
        className="rounded-2xl border border-neutral-200 bg-neutral-50 p-5 sm:p-6"
      >
        <div className="flex items-center gap-4">
          <div
            className={`relative grid size-14 shrink-0 place-items-center rounded-xl bg-foreground text-background ${playing ? "" : "opacity-90"}`}
            aria-hidden
          >
            <Bars active={playing && !loading} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs uppercase tracking-wider text-neutral-500">
              {reconnecting
                ? "Reconnecting…"
                : loading
                  ? "Loading…"
                  : playing
                    ? "Now playing"
                    : "Paused"}{" "}
              · {index + 1} / {chants.length}
            </p>
            <p className="truncate text-lg leading-snug" title={current?.title}>
              {current?.title}
            </p>
          </div>
          {current && (
            <DownloadLink chant={current} className="size-10 shrink-0" />
          )}
        </div>

        {/* seek */}
        <div className="mt-5">
          <div className="relative h-5">
            <div className="pointer-events-none absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 overflow-hidden rounded-full bg-neutral-200">
              <div
                className="absolute inset-y-0 left-0 bg-neutral-300"
                style={{ width: `${bufferedPct}%` }}
              />
              <div
                className="absolute inset-y-0 left-0 bg-foreground"
                style={{ width: `${progress}%` }}
              />
            </div>
            <input
              type="range"
              aria-label="Seek"
              min={0}
              max={duration || 0}
              step={0.1}
              value={Math.min(time, duration || 0)}
              onChange={(e) => seek(Number(e.target.value))}
              disabled={!duration}
              className="player-range absolute inset-0 w-full"
            />
          </div>
          <div className="mt-1 flex justify-between font-mono text-xs tabular-nums text-neutral-500">
            <span>{fmt(time)}</span>
            <span>{duration ? `-${fmt(duration - time)}` : "--:--"}</span>
          </div>
        </div>

        {/* controls */}
        <div className="mt-3 flex items-center justify-between gap-2">
          <IconButton
            label={shuffle ? "Shuffle on" : "Shuffle off"}
            pressed={shuffle}
            onClick={() => setShuffle((s) => !s)}
          >
            <ShuffleIcon />
          </IconButton>

          <div className="flex items-center gap-2 sm:gap-4">
            <IconButton label="Previous" onClick={prev}>
              <PrevIcon />
            </IconButton>
            <button
              type="button"
              onClick={toggle}
              aria-label={playing ? "Pause" : "Play"}
              className="grid size-14 place-items-center rounded-full bg-foreground text-background shadow-sm transition hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            >
              {loading && playing ? (
                <Spinner />
              ) : playing ? (
                <PauseIcon />
              ) : (
                <PlayIcon />
              )}
            </button>
            <IconButton label="Next" onClick={next}>
              <NextIcon />
            </IconButton>
          </div>

          <IconButton
            label={`Repeat ${repeat}`}
            pressed={repeat !== "off"}
            onClick={() =>
              setRepeat((r) =>
                r === "off" ? "all" : r === "all" ? "one" : "off",
              )
            }
          >
            <RepeatIcon one={repeat === "one"} />
          </IconButton>
        </div>

        {/* volume */}
        <div className="mt-4 hidden items-center gap-3 sm:flex">
          <IconButton
            label={muted ? "Unmute" : "Mute"}
            onClick={() => setMuted((m) => !m)}
            small
          >
            <VolumeIcon level={muted ? 0 : volume} />
          </IconButton>
          <div className="relative h-5 w-32">
            <div className="pointer-events-none absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 overflow-hidden rounded-full bg-neutral-200">
              <div
                className="absolute inset-y-0 left-0 bg-neutral-500"
                style={{ width: `${(muted ? 0 : volume) * 100}%` }}
              />
            </div>
            <input
              type="range"
              aria-label="Volume"
              min={0}
              max={1}
              step={0.01}
              value={muted ? 0 : volume}
              onChange={(e) => {
                setVolume(Number(e.target.value));
                setMuted(false);
              }}
              className="player-range absolute inset-0 w-full"
            />
          </div>
          <span className="ml-auto text-xs text-neutral-400">
            Space play · ←/→ seek · Shift+←/→ skip
          </span>
        </div>
      </section>

      {/* playlist */}
      <section aria-label="Playlist">
        <div className="mb-3 flex items-center justify-between gap-4">
          <h2 className="text-sm font-medium uppercase tracking-wider text-neutral-500">
            {chants.length} {chants.length === 1 ? "chant" : "chants"}
          </h2>
          {chants.length > 8 && (
            <input
              type="search"
              placeholder="Search…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-40 rounded-md border border-neutral-200 bg-white px-3 py-1 text-sm outline-none focus:border-neutral-400"
            />
          )}
        </div>

        <ol className="divide-y divide-neutral-100 overflow-hidden rounded-xl border border-neutral-200">
          {visible.map(({ c, i }) => {
            const active = i === index;
            const broken = failed.has(c.key);
            return (
              <li
                key={c.key}
                className={`flex items-center pr-2 transition-colors ${
                  active ? "bg-neutral-100" : "hover:bg-neutral-50"
                } ${broken ? "opacity-50" : ""}`}
              >
                <button
                  type="button"
                  onClick={() => (active ? toggle() : playAt(i))}
                  aria-current={active ? "true" : undefined}
                  className="group flex min-w-0 flex-1 items-center gap-4 py-3 pl-4 pr-2 text-left"
                >
                  <span className="grid w-6 shrink-0 place-items-center font-mono text-xs tabular-nums text-neutral-400">
                    {active && playing ? (
                      <Bars active small />
                    ) : (
                      <>
                        <span className="group-hover:hidden">
                          {(i + 1).toString().padStart(2, "0")}
                        </span>
                        <span className="hidden text-foreground group-hover:block">
                          <PlayIcon small />
                        </span>
                      </>
                    )}
                  </span>
                  <span
                    className={`min-w-0 flex-1 truncate ${active ? "font-medium" : ""}`}
                  >
                    {c.title}
                  </span>
                  {broken ? (
                    <span className="text-xs text-red-500">unavailable</span>
                  ) : active && duration ? (
                    <span className="font-mono text-xs tabular-nums text-neutral-500">
                      {fmt(duration)}
                    </span>
                  ) : c.size ? (
                    <span className="font-mono text-xs tabular-nums text-neutral-400">
                      {(c.size / 1_048_576).toFixed(1)} MB
                    </span>
                  ) : null}
                </button>
                {!broken && (
                  <DownloadLink chant={c} className="size-8 shrink-0" small />
                )}
              </li>
            );
          })}
          {visible.length === 0 && (
            <li className="px-4 py-6 text-center text-sm text-neutral-500">
              Nothing matches “{query}”.
            </li>
          )}
        </ol>
      </section>
    </div>
  );
}

/* --------------------------------- pieces --------------------------------- */

function IconButton({
  label,
  onClick,
  pressed,
  small,
  children,
}: {
  label: string;
  onClick: () => void;
  pressed?: boolean;
  small?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={`relative grid ${small ? "size-8" : "size-10"} place-items-center rounded-full transition hover:bg-neutral-200/70 active:scale-95 focus-visible:outline-2 focus-visible:outline-foreground ${
        pressed === undefined
          ? "text-foreground"
          : pressed
            ? "text-foreground"
            : "text-neutral-400"
      }`}
    >
      {children}
      {pressed && (
        <span className="absolute bottom-1 size-1 rounded-full bg-foreground" />
      )}
    </button>
  );
}

function Bars({ active, small }: { active: boolean; small?: boolean }) {
  return (
    <span
      className={`flex items-end gap-[3px] ${small ? "h-3" : "h-6"}`}
      data-active={active}
    >
      {[0, 1, 2, 3].map((n) => (
        <span
          key={n}
          className={`eq-bar ${small ? "w-[2px]" : "w-[3px]"} rounded-full bg-current`}
          style={{ animationDelay: `${n * -0.27}s` }}
        />
      ))}
    </span>
  );
}

const svg = (small?: boolean) => ({
  width: small ? 14 : 20,
  height: small ? 14 : 20,
  viewBox: "0 0 24 24",
});

function PlayIcon({ small }: { small?: boolean }) {
  return (
    <svg aria-hidden="true" {...svg(small)} fill="currentColor">
      <path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5Z" />
    </svg>
  );
}
function PauseIcon() {
  return (
    <svg aria-hidden="true" {...svg()} fill="currentColor">
      <rect x="6" y="4" width="4" height="16" rx="1.2" />
      <rect x="14" y="4" width="4" height="16" rx="1.2" />
    </svg>
  );
}
function PrevIcon() {
  return (
    <svg aria-hidden="true" {...svg()} fill="currentColor">
      <rect x="4" y="5" width="2.5" height="14" rx="1" />
      <path d="M20 5.7v12.6a1 1 0 0 1-1.54.84L9 12.84a1 1 0 0 1 0-1.68l9.46-6.3A1 1 0 0 1 20 5.7Z" />
    </svg>
  );
}
function NextIcon() {
  return (
    <svg aria-hidden="true" {...svg()} fill="currentColor">
      <rect x="17.5" y="5" width="2.5" height="14" rx="1" />
      <path d="M4 5.7v12.6a1 1 0 0 0 1.54.84L15 12.84a1 1 0 0 0 0-1.68L5.54 4.86A1 1 0 0 0 4 5.7Z" />
    </svg>
  );
}
function ShuffleIcon() {
  return (
    <svg
      aria-hidden="true"
      {...svg()}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
    </svg>
  );
}
function RepeatIcon({ one }: { one: boolean }) {
  return (
    <svg
      aria-hidden="true"
      {...svg()}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m17 2 4 4-4 4" />
      <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
      <path d="m7 22-4-4 4-4" />
      <path d="M21 13v1a4 4 0 0 1-4 4H3" />
      {one && (
        <text
          x="12"
          y="14.5"
          fontSize="7"
          fontWeight="700"
          textAnchor="middle"
          fill="currentColor"
          stroke="none"
        >
          1
        </text>
      )}
    </svg>
  );
}
function VolumeIcon({ level }: { level: number }) {
  return (
    <svg
      aria-hidden="true"
      {...svg(true)}
      width={18}
      height={18}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M11 5 6 9H2v6h4l5 4V5Z" fill="currentColor" />
      {level === 0 ? (
        <path d="m22 9-6 6M16 9l6 6" />
      ) : (
        <>
          <path d="M15.5 8.5a5 5 0 0 1 0 7" />
          {level > 0.5 && <path d="M19 5a10 10 0 0 1 0 14" />}
        </>
      )}
    </svg>
  );
}
function DownloadLink({
  chant,
  className = "",
  small,
}: {
  chant: Chant;
  className?: string;
  small?: boolean;
}) {
  const size = chant.size ? ` (${(chant.size / 1_048_576).toFixed(0)} MB)` : "";
  return (
    <a
      href={`/listenings/download?key=${encodeURIComponent(chant.key)}`}
      download
      aria-label={`Download ${chant.title}${size}`}
      title={`Download${size}`}
      className={`grid place-items-center rounded-full text-neutral-500 no-underline transition hover:bg-neutral-200/70 hover:text-foreground active:scale-95 focus-visible:outline-2 focus-visible:outline-foreground ${className}`}
    >
      <DownloadIcon small={small} />
    </a>
  );
}

function DownloadIcon({ small }: { small?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      width={small ? 16 : 20}
      height={small ? 16 : 20}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 4v11" />
      <path d="m7 10 5 5 5-5" />
      <path d="M5 20h14" />
    </svg>
  );
}

function Spinner() {
  return (
    <svg aria-hidden="true" {...svg()} className="animate-spin" fill="none">
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke="currentColor"
        strokeOpacity=".25"
        strokeWidth="3"
      />
      <path
        d="M21 12a9 9 0 0 0-9-9"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}
