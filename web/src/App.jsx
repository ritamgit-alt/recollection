import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { STEPS, fingerprintWith } from './proof.js';
import { WORDS, backOf, by, claim, days, frontOf, proof, say, site, words } from './data.js';
import { sayDay } from './year.js';
import { useKept } from './store.js';
import { countNamed, oneLine, picture, save, yearFile } from './theirs.js';
import { createSound } from './sound.js';
import { sha256Hex } from '../../site/verify.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch = matchMedia('(hover: none)').matches;
const goTo = (id) => document.getElementById(id).scrollIntoView({ behavior: calm ? 'auto' : 'smooth' });
const { named, found } = site.year, blank = 365 - named.length - found.length;

// A sheet of paper on the page. The 3D sheet for the same day flies here, then this one takes over.
// With onTurn it can be dragged over by hand; letting go early lets it fall back.
function Sheet({ day, place, turned = false, className = '', front, back, onTurn }) {
  const leaf = useRef(null), angle = useRef(turned ? 180 : 0), drag = useRef(null);
  const lay = (deg, by) => { leaf.current.style.transition = by; leaf.current.style.transform = `rotateY(${deg}deg)`; };
  useLayoutEffect(() => {
    if (!back) return;
    if ((Math.abs(Math.round(angle.current / 180)) % 2 === 1) !== turned) angle.current += turned ? 180 : -180;
    lay(angle.current, '');
  }, [turned, back != null]);
  const hold = onTurn && {
    onPointerDown: (e) => { if (!e.button && !e.target.closest('textarea, a, button')) drag.current = { x: e.clientX, id: e.pointerId, by: 0 }; },
    onPointerMove: (e) => {
      const d = drag.current;
      if (!d) return;
      d.by = e.clientX - d.x;
      if (!d.live && Math.abs(d.by) > 6) { d.live = true; e.currentTarget.setPointerCapture(d.id); }
      if (d.live) lay(angle.current + Math.max(-175, Math.min(175, (d.by / e.currentTarget.offsetWidth) * 170)), 'none');
    },
    onPointerUp: (e) => {
      const d = drag.current; drag.current = null;
      if (!d) return;
      if (d.live && Math.abs(d.by) < e.currentTarget.offsetWidth * 0.22) return lay(angle.current, '');
      if (d.live) angle.current += d.by > 0 ? 180 : -180;
      onTurn();
    },
    onPointerCancel: () => { if (drag.current?.live) lay(angle.current, ''); drag.current = null; },
  };
  return (
    <div className={`dock ${back ? 'turns' : ''} ${onTurn ? 'held' : ''} ${className}`} data-sheet={day} data-place={place} data-side={turned ? 'back' : 'front'} {...hold}>
      <div className="leaf" ref={leaf}>
        <div className="face paper" inert={turned}>{front}</div>
        {back && <div className="face paper back" inert={!turned}>{back}</div>}
      </div>
    </div>
  );
}
const Corrected = ({ text, strike }) => {
  if (!strike) return text;
  const [a, b] = text.split(strike[0]);
  return <>{a}<s>{strike[0]}</s> <ins>{strike[1]}</ins>{b}</>;
};

function Opening({ mine, keep, stage }) {
  const [text, setText] = useState(mine ?? '');
  const done = (v) => { keep(v); goTo('year'); };
  return (
    <section className="opening" data-scene="pile">
      <p className="top"><span>To the Best of My Recollection</span><span>Written 31 December 2026</span></p>
      <div className="stack" data-pile>
        <Sheet day="2026-03-10" place="opening" front={
          <form onSubmit={(e) => { e.preventDefault(); done(text.trim()); }}>
            <h1>What did you do on Tuesday, 10 March 2026?</h1>
            <label htmlFor="yours">Write one line, from memory. It stays on your device.</label>
            <input id="yours" value={text} maxLength={120} autoComplete="off" onChange={(e) => { setText(e.target.value); stage.current?.stir(); }} />
            <div className="buttons">
              <button>Keep my answer</button>
              <button type="button" className="quiet" onClick={() => { setText(''); done(''); }}>I don’t remember</button>
            </div>
          </form>} />
      </div>
    </section>
  );
}

function Year({ mine, hover }) {
  let line = touch ? 'Touch any sheet to read it.' : 'Point at any sheet to read it.';
  if (hover && !hover.turned) {
    const d = hover.date;
    line = d === '2026-03-10' && mine != null ? `${sayDay(d)}. This one is yours.` : `${sayDay(d)}. ${frontOf[d] ? `${frontOf[d]}.` : 'I didn’t name this day.'}`;
  }
  return (
    <section className="hang" id="year" data-scene="wall">
      <div className="still">
        <div className="words">
          <h2>This is my whole year, one sheet for each day</h2>
          <p>I started it at home in Kolkata and ended it in Vilnius. On 31 December I wrote it down from memory, then locked it so I couldn’t change a word. Out of 365 days, I could name {named.length}.{mine != null && ' Yours hangs there too, on 10 March.'}</p>
          <p className="caption">{line}</p>
        </div>
        <div className="wall" data-wall />
      </div>
    </section>
  );
}

const GAME = [['C19', '2026-06-25'], ['C16', '2026-06-01'], ['C28', '2026-08-29'], ['C10', '2026-04-30'], ['C17', '2026-06-11']];
function Believe() {
  const [n, setN] = useState(0), [answers, setAnswers] = useState([]);
  const over = n >= GAME.length, [id, day] = GAME[Math.min(n, GAME.length - 1)], e = by[id], c = claim(e);
  const answered = over || answers.length > n, believed = answers[Math.min(n, GAME.length - 1)], next = useRef(null);
  useEffect(() => { if (answered && !over) next.current?.focus({ preventScroll: true }); }, [answered, over]);
  const known = GAME.filter(([g]) => by[g].verdict !== 'none');
  const called = GAME.filter(([g], i) => by[g].verdict !== 'none' && answers[i] === (by[g].verdict === 'right')).length;
  const right = e.verdict === 'right';
  const reply = e.verdict === 'none' ? 'Nobody can tell.' : right ? (believed ? 'You were right to believe me.' : 'I had this one.') : (believed ? 'I fooled us both.' : 'Good call.');
  return (
    <section className="two" id="believe" data-scene="game">
      <div className="words">
        <h2>Would you believe me?</h2>
        {over ? <>
          <p>You called {called} of {known.length}. The other one has no record, so nobody can call it. Not even me.</p>
          <div className="buttons"><button className="light" onClick={() => goTo('turn')}>Turn the whole year over</button><button className="ghost" onClick={() => { setN(0); setAnswers([]); }}>Start again</button></div>
        </> : <>
          <p>Five things I was sure about, from the year I moved. Decide first, then the sheet turns over and shows what the records say.</p>
          <div className="buttons" aria-live="polite">
            {answered ? <button className="light" ref={next} onClick={() => setN(n + 1)}>{n + 1 < GAME.length ? 'Next sheet' : 'See how you did'}</button>
              : <><button className="light" onClick={() => setAnswers([...answers, true])}>I believe you</button><button className="ghost" onClick={() => setAnswers([...answers, false])}>I doubt it</button></>}
          </div>
        </>}
      </div>
      <Sheet key={id} day={day} place={`game-${id}`} className="upright" turned={answered}
        front={<><p className="ink big">{c.What}, {c.When}.</p><p className="small">I was {c.Sure}% sure.</p></>}
        back={<><p className={`verdict ${e.verdict}`}>{WORDS[e.verdict]}</p><p className="ink"><Corrected text={`${c.What}, ${c.When}.`} strike={e.strike} /></p><p>{reply} <span className={e.verdict === 'none' ? 'pencil' : 'red'}>{e.record}</span></p></>} />
    </section>
  );
}

// Pointing at the words picks out those days on the wall.
function Show({ set, stage, children }) {
  const on = () => stage.current?.focus(set), off = () => stage.current?.focus(null);
  return <button className="show" onPointerEnter={on} onPointerLeave={off} onFocus={on} onBlur={off} onClick={on}>{children}</button>;
}
function Turn({ hover, stage }) {
  const ref = useRef(null), [step, setStep] = useState(0);
  useEffect(() => {
    const look = () => {
      const r = ref.current.getBoundingClientRect(), p = -r.top / (r.height - innerHeight);
      setStep(p < 0.08 ? 0 : p < 0.42 ? 1 : p < 0.68 ? 2 : 3);
    };
    look(); addEventListener('scroll', look, { passive: true });
    return () => removeEventListener('scroll', look);
  }, []);
  const lines = [
    ['Then I opened the records', 'My emails, photos and browser history, one day at a time.'],
    [`They gave me back ${found.length} more days`, 'Red is what the records say. Some of it I had wrong. Most of it I had left out.'],
    [`This page has nothing for the other ${blank}`, 'I didn’t name them. My browser may know more about some of them, but I only looked up what I had written.'],
    [`${named.length + found.length} days are left`, <>I named <Show set="named" stage={stage}>{named.length} of them</Show>. The records gave me <Show set="found" stage={stage}>the other {found.length}</Show>.</>],
  ];
  return (
    <section className="hang long" id="turn" data-scene="turn" ref={ref}>
      <div className="still">
        <div className="words steps">
          {lines.map(([h, p], i) => <div key={h} className={i === step ? 'on' : ''} inert={i !== step}><h2>{h}</h2><p>{p}</p></div>)}
          <p className="caption">{step < 3 ? '\u00a0' : !hover?.turned ? touch ? 'Touch a sheet. Touch again to turn it over.' : 'Point at a sheet to read it. Click to turn it over.' : `${sayDay(hover.date)}. ${hover.peek ? (frontOf[hover.date] ? `${frontOf[hover.date]}.` : 'I didn’t name this day.') : backOf[hover.date]}`}</p>
        </div>
        <div className="wall" data-wall />
      </div>
    </section>
  );
}

function Para({ e, view }) {
  const box = useRef(null);
  useLayoutEffect(() => {
    // Each note sits in the margin beside its line, or just below the note before it.
    const settle = () => {
      let free = 0;
      for (const li of box.current.querySelectorAll('li[data-for]')) {
        const at = box.current.querySelector(`mark[data-n="${li.dataset.for}"]`).offsetTop, top = Math.max(at, free);
        li.style.marginTop = innerWidth >= 1000 && top > free ? `${Math.round((top - free) / 32) * 32}px` : '';
        free = top + li.offsetHeight;
      }
    };
    settle(); document.fonts.ready.then(() => box.current && settle()); addEventListener('resize', settle);
    return () => removeEventListener('resize', settle);
  }, [view]);
  const parts = [];
  let rest = e.text;
  e.marks.forEach((m, n) => {
    const at = rest.indexOf(m.find);
    parts.push(rest.slice(0, at), <mark key={n} data-n={n} className={m.verdict}>{m.find}</mark>);
    if (m.add) parts.push(<ins key={`a${n}`} className="add"> {m.add}</ins>);
    rest = rest.slice(at + m.find.length);
  });
  const waiting = e.marks.filter((m) => m.verdict === 'unchecked').length;
  return (
    <div className="para" ref={box}>
      <p className="ink">{parts}{rest}</p>
      <ul className="notes">
        {e.marks.map((m, n) => m.note && <li key={n} data-for={n} className={m.verdict}>{m.note}</li>)}
        {waiting > 0 && <li className="none">{waiting === 1 ? 'One sentence here is still to be checked.' : 'Two sentences here are still to be checked.'}</li>}
      </ul>
    </div>
  );
}
function Page() {
  const [view, setView] = useState('record');
  return (
    <section className="read" data-scene="page">
      <div className="paper wide" data-view={view}>
        <h2>The page I wrote</h2>
        <fieldset className="switch"><legend className="hide">Show my page as</legend>
          {[['memory', 'What I wrote'], ['record', 'With the corrections']].map(([v, t]) =>
            <label key={v}><input type="radio" name="view" checked={view === v} onChange={() => setView(v)} /><span>{t}</span></label>)}
        </fieldset>
        {['P01', 'P02', 'P03', 'P04', 'P05', 'P06', 'P07', 'P08', 'P09'].map((id) => by[id] ? <Para key={id} e={by[id]} view={view} /> : <p key={id} className="pencil secret">I kept this paragraph private.</p>)}
      </div>
    </section>
  );
}

function Days() {
  const [n, setN] = useState(10), [open, setOpen] = useState(() => new Set());
  const e = days[n], turned = open.has(e.id), title = say(e.date, { weekday: 'long', day: 'numeric', month: 'long' });
  const flip = () => setOpen((s) => { const x = new Set(s); x.has(e.id) ? x.delete(e.id) : x.add(e.id); return x; });
  return (
    <section className="two days" id="days" data-scene="days">
      <div className="words">
        <h2>What did I do on these twelve days?</h2>
        <p>After my year was locked, a public dice draw picked eleven dates. I added 10 March myself. I wrote what I thought I did, locked that too, and only then looked. Take a sheet by the edge and turn it over.</p>
        <div className="tabs" role="group" aria-label="Choose a day">
          {days.map((d, i) => <button key={d.id} data-tab={d.date} aria-pressed={i === n} onClick={() => setN(i)}><span>{say(d.date, { day: 'numeric', month: 'short' })}</span></button>)}
        </div>
      </div>
      <div className="desk">
        <Sheet key={e.id} day={e.date} place={`day-${e.date}`} className="upright" turned={turned} onTurn={flip}
          front={<><h3>{title}</h3><p className="ink big">{e.text}</p></>}
          back={<><p className={`verdict ${e.verdict}`}>{WORDS[e.verdict]}</p><h3>{title}</h3>
            {e.strike && <p className="ink"><Corrected text={e.text} strike={e.strike} /></p>}
            <p className={e.verdict === 'none' ? 'pencil' : 'red'}>{e.record}</p>
            {e.missing && <><p className="lead">{e.verdict === 'none' ? 'What I found instead' : 'What I left out'}</p><ul className="left">{e.missing.map((m) => <li key={m}>{m}</li>)}</ul></>}
            {e.after && <p>What I said when I saw it: <span className="ink said">“{e.after}”</span></p>}</>} />
        <div className="buttons"><button className="light" onClick={flip}>{turned ? 'Turn it back' : 'Turn it over'}</button>
          <button className="ghost" onClick={() => setN((n + 1) % days.length)}>Next day</button></div>
      </div>
    </section>
  );
}

function Every() {
  const n = site.count;
  return (
    <section className="read" data-scene="page">
      <div className="paper wide">
        <h2>Mostly, I left things out</h2>
        <p>The records back {n.right} of the {n.total} entries I locked. {n.date} have the wrong date, {n.wrong} is plainly wrong, and {n.none} have no record at all. I kept {n.private} private, and {site.privatePages.length === 2 ? 'two paragraphs' : 'part'} of the page I wrote.{n.unchecked > 0 && ` ${n.unchecked} are still to be checked.`}</p>
        <details><summary>{n.unchecked > 0 ? 'See every entry checked so far' : 'See every entry I’m sharing'}</summary><ol className="all">
          {site.shown.filter((e) => e.verdict).map((e) => {
            const c = e.id[0] === 'C' && claim(e), text = c ? `${c.What}, ${c.When}.` : `${sayDay(e.id.slice(2))}: ${e.text}`;
            return <li key={e.id}><span className={`verdict ${e.verdict}`}>{WORDS[e.verdict]}</span><p className="ink"><Corrected text={text} strike={e.strike} /></p>{c && c.seen && <p>I had seen something about this again shortly before I wrote it.</p>}<p className={e.verdict === 'none' ? 'pencil' : 'red'}>{e.record}</p>{e.after && <p>What I said afterwards: <span className="ink said">“{e.after}”</span></p>}</li>;
          })}</ol></details>
      </div>
    </section>
  );
}

const TRY = by['D-2026-11-28'], LOCKED = proof.receipts[1].memo.split('sha256:')[1];
function Proof({ stage }) {
  const [text, setText] = useState(TRY.text), [code, setCode] = useState(LOCKED), [steps, setSteps] = useState([]), [busy, setBusy] = useState(false);
  const same = code === LOCKED;
  useEffect(() => { let live = true; fingerprintWith(proof.raw[1], TRY, text).then((c) => live && setCode(c)); return () => { live = false; }; }, [text]);
  useEffect(() => { stage.current?.setLoose(same ? 0 : 1); }, [same, stage]);
  const check = async () => {
    setBusy(true); setSteps([]);
    for (const [label, run] of STEPS) {
      setSteps((s) => [...s, { text: label }]);
      const result = await run(proof).catch(() => ({ text: `${label}: no answer. Check your connection and try again.` }));
      setSteps((s) => [...s.slice(0, -1), result]);
    }
    setBusy(false);
  };
  return (
    <section className="two proof" id="proof" data-scene="proof">
      <div className="paper">
        <h2>Try to change my answer</h2>
        <p>I was wrong about 28 November. I didn’t stay in my dorm. Fix it for me, and watch the pile.</p>
        <label className="hide" htmlFor="fix">My locked answer for 28 November</label>
        <textarea id="fix" className="ink" rows={3} maxLength={300} value={text} spellCheck={false} onChange={(e) => setText(e.target.value)} />
        <p className={same ? 'state' : 'state red'} role="status">{same ? 'These are the words I locked. The pile holds.' : 'The code no longer matches, so the pile comes apart.'}</p>
        <dl><dt>Code I put on Solana</dt><dd>{LOCKED}</dd><dt>Code of what it says now</dt><dd className={same ? '' : 'red'}>{code}</dd></dl>
        <div className="buttons"><button className="quiet" disabled={text === TRY.text} onClick={() => setText(TRY.text)}>Put my words back</button></div>
        <h3>Check all of it</h3>
        <p>I turned every entry into a code, then put one code for each lock on Solana’s test network, which stamped the time. Your browser can check them now. You don’t need an account or a wallet.</p>
        <div className="buttons"><button onClick={check} disabled={busy}>{busy ? 'Checking' : steps.length ? 'Check again' : 'Check the proof'}</button></div>
        <ol className="checks" aria-live="polite">{steps.map((s, i) => <li key={i} className={s.ok ? 'ok' : s.ok === false ? 'bad' : ''}>{s.text}{s.link && <> <a href={s.link} target="_blank" rel="noopener">{s.see ?? 'See it on Solana'}</a></>}</li>)}</ol>
        <h3>What this can’t prove</h3>
        <p>It can’t prove I didn’t look first. In the days before, I had seen some of my 2026 already, and I locked this note about it:</p>
        <p className="ink note">{by.S01.text}</p>
      </div>
      <div className="beside"><div className="heap" data-pile /></div>
    </section>
  );
}

function Yours({ mine, back, keepBack }) {
  const [turned, setTurned] = useState(false), field = useRef(null);
  const flip = () => { setTurned(!turned); if (!turned && !touch) setTimeout(() => field.current?.focus({ preventScroll: true }), 900); };
  return (
    <section className="two last" data-scene="last">
      <div className="words">
        <h2>Now open yours</h2>
        <p>Go to 10 March 2026 in your photos. Then turn your sheet over and write down what you left out.</p>
        <div className="buttons"><button className="light" onClick={flip}>{turned ? 'Turn it back' : 'Turn it over'}</button></div>
      </div>
      <div className="stack upright" data-pile>
        <Sheet day="2026-03-10" place="last" turned={turned} onTurn={flip}
          front={<><h3>Tuesday 10 March</h3><p className="ink big">{mine || 'I don’t remember.'}</p></>}
          back={<><h3><label htmlFor="left">What I left out</label></h3><textarea id="left" ref={field} className="red" rows={6} maxLength={300} value={back ?? ''} onChange={(e) => keepBack(e.target.value)} /><p className="small">This stays on your device too.</p></>} />
      </div>
    </section>
  );
}

function Fill({ year, write, hover, picked, pick, stage }) {
  const [text, setText] = useState(''), [locked, setLocked] = useState(null), field = useRef(null), day = useRef(null), go = useRef(null);
  const n = countNamed(year);
  useEffect(() => {
    if (!picked) return;
    setText(year[picked] ?? '');
    const later = setTimeout(() => field.current?.focus({ preventScroll: true }), calm ? 0 : 980);
    const esc = (e) => { if (e.key === 'Escape') pick(null); };
    addEventListener('keydown', esc);
    return () => { clearTimeout(later); removeEventListener('keydown', esc); };
  }, [picked]);
  useEffect(() => setLocked(null), [year]);
  const keep = () => {
    write(picked, oneLine(text)); pick(null); go.current?.focus({ preventScroll: true });
    if (oneLine(text)) setTimeout(() => stage.current?.ripple(picked), calm ? 0 : 900);
  };
  const lock = async () => {
    const when = new Date().toISOString(), file = yearFile(year, when), bytes = new TextEncoder().encode(file);
    setLocked({ code: await sha256Hex(bytes), when });
    save(new Blob([bytes], { type: 'text/plain' }), 'my-2026.txt');
  };
  const about = hover ? `${sayDay(hover.date)}. ${year[hover.date] || 'Nothing here yet.'}` : n === 0 ? 'Pick any sheet and write on it.' : `You’ve named ${n} of 365 ${n === 1 ? 'day' : 'days'}. ${n < named.length ? `I managed ${named.length}.` : n === named.length ? 'So did I.' : `I only managed ${named.length}.`}`;
  return (
    <section className="hang yours" id="yours-year" data-scene="yours">
      <div className="still">
        <div className="words">
          <h2>How much of 2026 can you name?</h2>
          <p>This year is yours. Pick a day and write one line, from memory. It never leaves your device.</p>
          <p className="caption" role="status">{about}</p>
          <div className="buttons tools">
            <label className="hide" htmlFor="which">Go to a day</label>
            <input id="which" ref={day} type="date" min="2026-01-01" max="2026-12-31" defaultValue="2026-07-04" />
            <button className="light" ref={go} onClick={() => { const v = day.current.value; if (v >= '2026-01-01' && v <= '2026-12-31') pick(v); }}>Write on this day</button>
            {n > 0 && <><button className="ghost" onClick={lock}>Lock my year</button><button className="ghost" onClick={async () => save(await picture(year), 'my-2026.png')}>Save a picture</button></>}
          </div>
          {locked && <p className="locked" role="status">Saved as my-2026.txt. Its code is <b>{locked.code}</b>. Post the code somewhere public. If anyone doubts you later, the file will only match if no letter has changed.</p>}
        </div>
        <div className="wall" data-wall />
        {picked && <div className="editor"><Sheet key={picked} day={picked} place={`write-${picked}`} className="upright" front={
          <form onSubmit={(e) => { e.preventDefault(); keep(); }}>
            <h3><label htmlFor="line">{say(picked, { weekday: 'long', day: 'numeric', month: 'long' })}</label></h3>
            <textarea id="line" ref={field} className="ink" rows={4} maxLength={120} value={text} onChange={(e) => { setText(e.target.value); stage.current?.stir(); }}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); keep(); } }} />
            <div className="buttons"><button>Hang it up</button>
              {picked in year && <button type="button" className="quiet" onClick={() => { write(picked, null); pick(null); }}>Rub it out</button>}
              <button type="button" className="quiet" onClick={() => pick(null)}>Cancel</button></div>
          </form>} /></div>}
      </div>
    </section>
  );
}

const readYear = (raw, old) => { try { const y = JSON.parse(raw); if (y && typeof y === 'object') return y; } catch { /* nothing kept yet */ } return old == null ? {} : { '2026-03-10': old }; };

export function App() {
  const canvas = useRef(null), months = useRef(null), stage = useRef(null), sound = useRef(null);
  const [hover, setHover] = useState(null), [picked, pick] = useState(null), [loud, setLoud] = useState(false), [solid, setSolid] = useState(false);
  const [raw, keepRaw] = useKept('my-2026'), [old] = useKept('my-10-march'), [back, keepBack] = useKept('my-10-march-back');
  const year = useMemo(() => readYear(raw, old), [raw, old]), mine = year['2026-03-10'] ?? null, latest = useRef(year);
  latest.current = year;
  sound.current ??= createSound();
  const write = (date, text) => { const next = { ...latest.current }; if (text == null || (text === '' && date !== '2026-03-10')) delete next[date]; else next[date] = text; keepRaw(JSON.stringify(next)); };
  const keepMine = (text) => write('2026-03-10', text);
  const show = useCallback(() => stage.current?.setTheirs(Object.fromEntries(Object.entries(latest.current).map(([d, t]) => [d, t || 'I don’t remember.']))), []);
  useEffect(() => { show(); }, [year, show]);
  useEffect(() => {
    let gone = false;
    const fonts = ['600 40px Vollkorn', '400 40px Vollkorn', '600 40px "Hanken Grotesk"'].map((f) => document.fonts.load(f));
    Promise.all([import('./stage.js'), Promise.race([Promise.allSettled(fonts), new Promise((r) => setTimeout(r, 2500))])]).then(([{ createStage }]) => {
      if (gone) return;
      stage.current = createStage(canvas.current, { words, named, found, calm, months: months.current, onHover: setHover, onPick: pick, onFlick: () => sound.current.flick(), onRustle: (v) => sound.current.rustle(v) });
      show();
      document.documentElement.classList.add('gl'); setSolid(true);
    }).catch((err) => console.warn('No 3D here, so the page shows without it.', err));
    return () => { gone = true; stage.current?.stop(); stage.current = null; document.documentElement.classList.remove('gl'); };
  }, [show]);
  return (
    <>
      <div className="months" ref={months} aria-hidden="true">{['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((m) => <span key={m}>{m}</span>)}</div>
      <canvas ref={canvas} aria-hidden="true" />
      {solid && <button className="sound" aria-pressed={loud} onClick={() => { sound.current.set(!loud); setLoud(!loud); if (!loud) sound.current.flick(0.5); }}>{loud ? 'Sound on' : 'Sound off'}</button>}
      <main>
        <Opening mine={mine} keep={keepMine} stage={stage} />
        <Year mine={mine} hover={hover} />
        <Believe />
        <Turn hover={hover} stage={stage} />
        <Page />
        <Days />
        <Every />
        <Proof stage={stage} />
        <Yours mine={mine} back={back} keepBack={keepBack} />
        <Fill year={year} write={write} hover={hover} picked={picked} pick={pick} stage={stage} />
      </main>
    </>
  );
}
