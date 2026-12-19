import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Trophy } from 'lucide-react';
import { motion } from 'motion/react';
import { GameCard } from './GameCard';
import { Connectors, winnerEdges } from './Connectors';
import { TeamLogo } from './TeamLogo';
import { teamVars } from '../lib/colors';
import { formatDay, shortVenue } from '../lib/format';
import { useMediaQuery } from '../lib/usePolling';

function roundDay(slots) {
  const dates = slots.filter((s) => s.game).map((s) => s.game.date).sort();
  return dates.length ? formatDay(dates[0]) : '';
}

function Column({ title, slots, focus, onOpen, className = '', labelOf = (s) => s.short }) {
  return (
    <div className={`col ${className}`}>
      <div className="col__head">
        <span>{title}</span>
        <span className="col__day">{roundDay(slots)}</span>
      </div>
      <div className="col__body">
        {slots.map((s) => (
          <GameCard key={s.id} slot={s} focus={focus} onOpen={onOpen} label={labelOf(s)} />
        ))}
      </div>
    </div>
  );
}

// `columns` run from the outside in: [{ title, slots, className? }].
function Tree({ name, sub, dir, columns, focus, onOpen }) {
  return (
    <div className={`tree tree--${dir}`}>
      <div className="tree__label" style={{ textAlign: dir === 'rtl' ? 'right' : 'left' }}>
        <span className="tree__name">{name}</span>
        <span className="tree__venue">{sub}</span>
      </div>
      <div className="tree__cols">
        {columns.map((c) => (
          <Column key={c.title} title={c.title} slots={c.slots} focus={focus} onOpen={onOpen} className={c.className} />
        ))}
      </div>
    </div>
  );
}

function peColumns(bracket) {
  const { qf, sf, final } = bracket.slots;
  return [
    { title: 'Quarterfinals', slots: qf },
    { title: 'Semifinals', slots: sf },
    { title: final.title, slots: [final], className: 'col--final' },
  ];
}

function ChampionPlate({ champion, title }) {
  if (!champion) {
    return (
      <div className="plate plate--empty">
        <Trophy size={30} strokeWidth={1.4} />
        <span>{title}</span>
        <strong>To be crowned</strong>
      </div>
    );
  }
  return (
    <motion.div
      className="plate"
      style={teamVars(champion)}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 220, damping: 22 }}
    >
      <div className="plate__glow" />
      <TeamLogo team={champion} size={88} />
      <span className="plate__kicker">
        <Trophy size={14} /> Champions
      </span>
      <strong className="plate__name">{champion.short}</strong>
      <span className="plate__mascot">{champion.mascot}</span>
    </motion.div>
  );
}

function CenterColumn({ event, slot, title = 'Championship', focus, onOpen }) {
  return (
    <div className="center">
      <div className="center__head">
        <Trophy size={18} />
        <span>{title}</span>
        {slot.game && <span className="col__day">{formatDay(slot.game.date)}</span>}
      </div>
      <ChampionPlate champion={event.champion} title={event.name} />
      <GameCard slot={slot} focus={focus} onOpen={onOpen} variant="hero" label="Title game" />
    </div>
  );
}

function Placement({ bracket, focus, onOpen }) {
  const ref = useRef(null);
  const { csf, fifth, third, seventh } = bracket.slots;
  const edges = useMemo(() => winnerEdges([fifth]), [fifth]);
  return (
    <section className="placement">
      <header className="placement__head">
        <span className="tree__name">{bracket.name}</span>
        <span className="placement__sub">Placement games · {shortVenue(bracket.venue)}</span>
      </header>
      <div className="placement__grid" ref={ref}>
        <Connectors containerRef={ref} edges={edges} focus={focus} />
        <div className="placement__col placement__col--csf">
          {csf.map((s) => (
            <GameCard key={s.id} slot={s} focus={focus} onOpen={onOpen} />
          ))}
        </div>
        <div className="placement__col placement__col--mid">
          <GameCard slot={fifth} focus={focus} onOpen={onOpen} />
        </div>
        <div className="placement__col placement__col--side">
          <GameCard slot={third} focus={focus} onOpen={onOpen} />
          <GameCard slot={seventh} focus={focus} onOpen={onOpen} />
        </div>
      </div>
    </section>
  );
}

// 12-team playoff, drawn from both sides toward the title game in the middle:
// first round, quarterfinals (bye teams on top), semifinal.
function PlayoffBracket({ event, focus, onOpen }) {
  const ref = useRef(null);
  const b = event.brackets[0];
  const edges = useMemo(() => {
    const { qf, sf, final } = b.slots;
    return winnerEdges([...qf, ...sf, final]);
  }, [b]);
  const { r1, qf, sf, final } = b.slots;
  const half = (i) => [
    { title: 'First Round', slots: r1.slice(i * 2, i * 2 + 2) },
    { title: 'Quarterfinals', slots: qf.slice(i * 2, i * 2 + 2) },
    { title: 'Semifinal', slots: [sf[i]], className: 'col--final' },
  ];
  const label = (i) => {
    const top = qf.slice(i * 2, i * 2 + 2).map((s) => s.sides[0].rank).filter(Boolean);
    const name = top.length === 2 ? `No. ${top[0]} & ${top[1]} side` : `Semifinal ${i + 1}`;
    const sub = sf[i].bowlGuessed ? 'Semifinal bowl TBD' : sf[i].game ? `Semifinal · ${sf[i].short}` : '';
    return { name, sub };
  };
  return (
    <div className="bracket">
      <div className="bracket__scroll">
        <div className="bracket__canvas is-two" ref={ref}>
          <Connectors containerRef={ref} edges={edges} focus={focus} />
          <Tree {...label(0)} dir="ltr" columns={half(0)} focus={focus} onOpen={onOpen} />
          <CenterColumn event={event} slot={final} title="National Title" focus={focus} onOpen={onOpen} />
          <Tree {...label(1)} dir="rtl" columns={half(1)} focus={focus} onOpen={onOpen} />
        </div>
      </div>
    </div>
  );
}

// Phones: one round per column, read left to right, so every opening game
// sits in the first column and a swipe moves to the next round. Two-bracket
// events stack bracket A over bracket B in each column; slot order already
// pairs feeders (qf[2i], qf[2i+1] -> sf[i]), so the tree lines up.
function roundsFor(event) {
  if (event.format === 'playoff') {
    const { r1, qf, sf, final } = event.brackets[0].slots;
    return [
      { key: 'r1', title: 'First Round', nav: 'R1', slots: r1 },
      { key: 'qf', title: 'Quarterfinals', nav: 'QF', slots: qf },
      { key: 'sf', title: 'Semifinals', nav: 'SF', slots: sf },
      { key: 'final', title: 'National Title', nav: 'Title', slots: [final] },
    ];
  }
  const bs = event.brackets;
  const all = (k) => bs.flatMap((b) => b.slots[k]);
  // Both brackets share a column, so name the bracket on each card.
  const owner = new Map(bs.flatMap((b) => Object.values(b.slots).flat().map((sl) => [sl.id, b])));
  const labelOf =
    bs.length > 1 ? (sl) => `${owner.get(sl.id).name.replace(/\s+Bracket$/i, '')} · ${sl.short || sl.title}` : undefined;
  const rounds = [
    { key: 'qf', title: 'Quarterfinals', nav: 'QF', slots: all('qf'), labelOf },
    { key: 'sf', title: 'Semifinals', nav: 'SF', slots: all('sf'), labelOf },
  ];
  if (bs.length > 1 && event.championship) {
    rounds.push({ key: 'bf', title: 'Bracket Finals', nav: 'Finals', slots: bs.map((b) => b.slots.final), labelOf });
    rounds.push({ key: 'final', title: 'Championship', nav: 'Title', slots: [event.championship] });
  } else {
    rounds.push({ key: 'final', title: bs[0].slots.final.title, nav: 'Final', slots: [bs[0].slots.final] });
  }
  return rounds;
}

// Card plus row gap, for sizing the columns off the busiest round.
const ROUND_ROW_PX = 122;

function RoundsBracket({ event, focus, onOpen }) {
  const ref = useRef(null);
  const scrollRef = useRef(null);
  const navRef = useRef(null);
  const [active, setActive] = useState(0);
  const rounds = useMemo(() => roundsFor(event), [event]);
  const edges = useMemo(() => winnerEdges(rounds.slice(1).flatMap((r) => r.slots)), [rounds]);
  const rows = Math.max(...rounds.map((r) => r.slots.length));
  const last = rounds.length - 1;

  const columns = () => (ref.current ? [...ref.current.querySelectorAll(':scope > .col')] : []);

  const onScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const cols = columns();
    if (!cols.length) return;
    // At the far right the last column may never reach the left edge.
    const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
    let best = 0;
    cols.forEach((c, i) => {
      if (Math.abs(c.offsetLeft - el.scrollLeft) < Math.abs(cols[best].offsetLeft - el.scrollLeft)) best = i;
    });
    setActive(atEnd ? cols.length - 1 : best);
  }, []);

  const go = (i) => {
    const col = columns()[i];
    if (col) scrollRef.current.scrollTo({ left: col.offsetLeft, behavior: 'smooth' });
  };

  // Stick the round tabs just under the (sticky) top bar.
  useEffect(() => {
    const bar = document.querySelector('.topbar');
    if (bar && navRef.current) navRef.current.style.top = `${bar.offsetHeight}px`;
  }, []);

  return (
    <div className="bracket bracket--rounds">
      <nav className="rounds__nav" ref={navRef} aria-label="Rounds">
        {rounds.map((r, i) => (
          <button
            key={r.key}
            type="button"
            className={`rounds__tab ${i === active ? 'is-on' : ''}`}
            aria-current={i === active ? 'step' : undefined}
            onClick={() => go(i)}
          >
            {r.nav}
          </button>
        ))}
      </nav>
      <div className="bracket__scroll rounds__scroll" ref={scrollRef} onScroll={onScroll}>
        <div className="bracket__canvas is-rounds" ref={ref} style={{ '--tree-h': `${rows * ROUND_ROW_PX}px` }}>
          <Connectors containerRef={ref} edges={edges} focus={focus} />
          {rounds.map((r, i) =>
            i === last ? (
              <div key={r.key} className="col col--title">
                <div className="col__head">
                  <span>{r.title}</span>
                  <span className="col__day">{roundDay(r.slots)}</span>
                </div>
                <div className="col__body">
                  <ChampionPlate champion={event.champion} title={event.name} />
                  <GameCard slot={r.slots[0]} focus={focus} onOpen={onOpen} variant="hero" label="Title game" />
                </div>
              </div>
            ) : (
              <Column key={r.key} title={r.title} slots={r.slots} focus={focus} onOpen={onOpen} labelOf={r.labelOf} />
            ),
          )}
        </div>
      </div>
    </div>
  );
}

export function EventBracket({ event, focus, onOpen }) {
  const phone = useMediaQuery('(max-width: 760px)');
  if (event.format === 'playoff') {
    if (!event.brackets[0].slots.qf.some((s) => s.game)) return <p className="empty">No games found for {event.name} yet.</p>;
    return phone ? <RoundsBracket event={event} focus={focus} onOpen={onOpen} /> : <PlayoffBracket event={event} focus={focus} onOpen={onOpen} />;
  }
  return <PlayersEraBracket event={event} focus={focus} onOpen={onOpen} phone={phone} />;
}

function PlayersEraBracket({ event, focus, onOpen, phone }) {
  const ref = useRef(null);
  const two = event.brackets.length > 1 && event.championship;
  const [A, B] = event.brackets;

  const edges = useMemo(() => {
    const slots = event.brackets.flatMap((b) => [...b.slots.sf, b.slots.final]);
    if (event.championship) slots.push(event.championship);
    return winnerEdges(slots);
  }, [event]);

  if (!A) return <p className="empty">No games found for {event.name} yet.</p>;

  const placements = (
    <div className={`placements ${two ? 'is-two' : ''}`}>
      {event.brackets.map((b) => (
        <Placement key={b.key} bracket={b} focus={focus} onOpen={onOpen} />
      ))}
    </div>
  );

  if (phone) {
    return (
      <>
        <RoundsBracket event={event} focus={focus} onOpen={onOpen} />
        {placements}
      </>
    );
  }

  return (
    <div className="bracket">
      <div className="bracket__scroll">
        <div className={`bracket__canvas ${two ? 'is-two' : 'is-one'}`} ref={ref}>
          <Connectors containerRef={ref} edges={edges} focus={focus} />
          <Tree name={A.name} sub={A.venue} dir="ltr" columns={peColumns(A)} focus={focus} onOpen={onOpen} />
          {two ? (
            <>
              <CenterColumn event={event} slot={event.championship} focus={focus} onOpen={onOpen} />
              <Tree name={B.name} sub={B.venue} dir="rtl" columns={peColumns(B)} focus={focus} onOpen={onOpen} />
            </>
          ) : (
            <div className="center center--solo">
              <div className="center__head">
                <Trophy size={18} />
                <span>Champion</span>
              </div>
              <ChampionPlate champion={event.champion} title={event.name} />
            </div>
          )}
        </div>
      </div>
      {placements}
    </div>
  );
}
