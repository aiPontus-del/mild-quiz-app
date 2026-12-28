'use client';
import { useEffect, useState } from 'react';
import { Card, Shape, Tag, Media, DoubleBadge, Avatar } from './ui';
import WorldMap, { Pin } from './WorldMap';
import { SHAPES } from '@/lib/game';

const accentBtn = {
  width: '100%', border: 'none', cursor: 'pointer', color: '#04211c',
  background: 'linear-gradient(180deg,#00C9AC,#00A58F)', borderRadius: 20, padding: 22,
  fontSize: 21, fontWeight: 800, letterSpacing: '-.01em', boxShadow: '0 16px 32px -14px rgba(0,165,143,.8)',
};
const ctrlBtn = { border: '1px solid rgba(0,0,0,.14)', background: '#fff', color: '#161616', borderRadius: 999, padding: '11px 18px', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' };

function CopyLinkButton({ pin }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    if (typeof window === 'undefined') return;
    const link = `${window.location.origin}/?pin=${pin}`;
    if (navigator.clipboard) navigator.clipboard.writeText(link).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {});
  };
  return (
    <button onClick={copy} className="mono" style={{ alignSelf: 'flex-start', border: '1px solid rgba(255,255,255,.4)', background: 'rgba(255,255,255,.14)', color: '#fff', borderRadius: 999, padding: '8px 14px', fontSize: 11, letterSpacing: '.08em', textTransform: 'uppercase', cursor: 'pointer' }}>
      {copied ? '✓ Kopierad' : 'Kopiera join-länk'}
    </button>
  );
}

function OptionTile({ i, text, type }) {
  const enter = { animation: 'qzRise .38s ease both', animationDelay: `${i * 70}ms` };
  if (type === 'truefalse') {
    const yes = i === 0;
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14, padding: '22px 24px', borderRadius: 20, background: yes ? '#00BFA5' : '#EF5350', color: '#fff', fontSize: 26, fontWeight: 800, ...enter }}>
        <span style={{ fontSize: 30 }}>{yes ? '✓' : '✕'}</span>{text}
      </div>
    );
  }
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 18, padding: '22px 24px', borderRadius: 20, background: SHAPES[i].color, color: SHAPES[i].dark ? '#3a2600' : '#fff', fontSize: 22, fontWeight: 700, ...enter }}>
      <Shape index={i} size={36} />{text}
    </div>
  );
}

// The image gets sharper as the time runs out and is clear when a tenth is left.
// Works from endsAt, not the whole seconds on the clock, so it is never shown
// sharp by mistake when the page is opened in the middle of a question.
function BlurredImage({ src, endsAt, timeLimit, paused, max }) {
  const leftNow = () => (endsAt ? Math.min(1, Math.max(0, (endsAt - Date.now()) / (timeLimit * 1000))) : 1);
  const [left, setLeft] = useState(leftNow);
  const [err, setErr] = useState(false);
  useEffect(() => {
    if (paused || !endsAt) return;
    setLeft(leftNow());
    const t = setInterval(() => setLeft(leftNow()), 250);
    return () => clearInterval(t);
  }, [endsAt, paused, timeLimit]);
  if (err) return <Media image={src} max={max} />;
  const blur = 70 * Math.pow(Math.max(0, (left - 0.1) / 0.9), 1.6);
  return (
    <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 18 }}>
      <div style={{ overflow: 'hidden', borderRadius: 18, background: '#D9D6CC', maxWidth: '100%' }}>
        <img src={src} alt="Suddig bild" onError={() => setErr(true)} style={{ display: 'block', height: max, maxWidth: '100%', objectFit: 'cover', filter: blur > 0.2 ? `blur(${blur.toFixed(1)}px)` : 'none', transition: 'filter .25s linear' }} />
      </div>
    </div>
  );
}

// Everybody's pin and the right place. Names only on the closest, or it gets crowded:
// three in a small group, otherwise just the winner.
function MapResults({ area, answer, place, guesses }) {
  const tag = { background: '#fff', color: '#161616', borderRadius: 8, padding: '2px 8px', fontSize: 13, fontWeight: 800, whiteSpace: 'nowrap', boxShadow: '0 1px 4px rgba(0,0,0,.3)' };
  const stack = { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 };
  const marks = guesses.map((g, i) => ({
    key: g.id, lat: g.guess.lat, lon: g.guess.lon, z: 200 - i,
    node: (
      <div style={{ ...stack, animation: 'qzRise .4s ease both', animationDelay: `${Math.min(i, 12) * 60}ms` }}>
        {i < (guesses.length > 8 ? 1 : 3) && <span style={tag}>{g.name}</span>}
        <Pin color={g.color} size={i < 3 ? 38 : 28}><Avatar avatar={g.avatar} initial={g.initial} color={g.color} size={i < 3 ? 22 : 16} /></Pin>
      </div>
    ),
  }));
  marks.push({
    key: 'facit', ...answer, z: 300,
    node: (
      <div style={{ position: 'relative', width: 26, height: 26, transform: 'translateY(50%)' }}>
        <div style={{ width: 26, height: 26, borderRadius: '50%', background: '#00A58F', border: '4px solid #fff', boxShadow: '0 0 0 3px #161616', animation: 'qzPop .5s ease both' }} />
        <span style={{ ...tag, position: 'absolute', top: 34, left: '50%', transform: 'translateX(-50%)', background: '#161616', color: '#fff', fontSize: 15 }}>{place || 'Rätt plats'}</span>
      </div>
    ),
  });
  return <WorldMap area={area} marks={marks} fit line={guesses[0] && [guesses[0].guess, answer]} height={400} label="Karta med allas pins och rätt plats" />;
}

function GuessList({ guesses, show }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {guesses.slice(0, 5).map((g, i) => (
        <div key={g.id} style={{ display: 'flex', alignItems: 'center', gap: 10, background: i === 0 ? 'rgba(0,191,165,.12)' : '#F4F3EF', borderRadius: 12, padding: '8px 14px', animation: 'qzRise .35s ease both', animationDelay: `${i * 80}ms` }}>
          {i === 0 && <span style={{ fontSize: 16 }}>🎯</span>}
          <Avatar avatar={g.avatar} initial={g.initial} color={g.color} size={26} />
          <span style={{ flex: 1, fontWeight: 600, fontSize: 14 }}>{g.name}</span>
          {show(g)}
        </div>
      ))}
      {guesses.length === 0 && <p className="mono" style={{ color: '#9A988E', fontSize: 13, textAlign: 'center' }}>Inga gissningar hann in…</p>}
    </div>
  );
}

function OrderResults({ question, distribution }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <span className="mono" style={{ fontSize: 11, letterSpacing: '.14em', textTransform: 'uppercase', color: '#6E6C63' }}>Rätt ordning</span>
      {question.correct.map((c, i) => (
        <div key={c} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '14px 18px', borderRadius: 16, background: SHAPES[c].color, color: SHAPES[c].dark ? '#3a2600' : '#fff', fontWeight: 700, animation: 'qzRise .4s ease both', animationDelay: `${i * 250}ms` }}>
          <span className="mono" style={{ fontSize: 22 }}>{i + 1}</span>
          <span style={{ flex: 1, fontSize: 19 }}>{question.choices[c]}</span>
          {question.facts && question.facts[i] && <span className="mono" style={{ fontSize: 19 }}>{question.facts[i]}</span>}
          <span className="mono" style={{ fontSize: 13, background: 'rgba(0,0,0,.18)', borderRadius: 999, padding: '4px 10px' }}>{distribution[i]} rätt</span>
        </div>
      ))}
    </div>
  );
}

export function HostLobby({ pin, joinUrl, players, quiz, quizzes, notice, onPickQuiz, onStart, qr }) {
  return (
    <Card>
      <div style={{ padding: '34px 38px 38px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
            <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#EF5350', animation: 'qzDot 1.5s infinite' }} />
            <Tag>Live lobby</Tag>
          </span>
          <span className="mono" style={{ fontSize: 13, color: '#6E6C63' }}>
            <strong style={{ color: '#161616', fontSize: 16 }}>{players.length}</strong> spelare inne
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
          <span className="mono" style={{ fontSize: 11, color: '#9A988E', textTransform: 'uppercase', letterSpacing: '.14em' }}>Quiz:</span>
          <select value={quiz.id} onChange={(e) => onPickQuiz(e.target.value)}
            style={{ fontFamily: 'inherit', fontWeight: 700, fontSize: 15, padding: '8px 12px', borderRadius: 12, border: '1px solid rgba(0,0,0,.12)', background: '#fff', cursor: 'pointer' }}>
            {!quiz.id && <option value="">Välj quiz…</option>}
            {quizzes.map((q) => <option key={q.id} value={q.id}>{q.title} · {q.count ?? (q.questions && q.questions.length)} frågor</option>)}
          </select>
          <a href="/admin" target="mild-admin" style={{ marginLeft: 'auto', fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '.1em', textTransform: 'uppercase', color: '#00A58F', textDecoration: 'none' }}>✎ Skapa / redigera quiz</a>
        </div>

        {notice && <div role="alert" style={{ background: '#FDE7E7', color: '#C62828', borderRadius: 14, padding: '14px 18px', marginBottom: 18, fontSize: 18, fontWeight: 700 }}>{notice}</div>}

        <div style={{ display: 'grid', gridTemplateColumns: '360px 1fr', gap: 22 }}>
          <div style={{ background: 'linear-gradient(158deg,#00C9AC,#00997F)', borderRadius: 24, padding: 30, color: '#fff', display: 'flex', flexDirection: 'column', gap: 22 }}>
            <div>
              <div className="mono" style={{ fontSize: 11, letterSpacing: '.16em', textTransform: 'uppercase', opacity: .8, marginBottom: 4 }}>Spel-PIN</div>
              <div className="mono" style={{ fontWeight: 700, fontSize: 48, letterSpacing: '.06em', lineHeight: 1 }}>{pin}</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <div style={{ width: 108, height: 108, background: '#fff', borderRadius: 16, padding: 8, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {qr ? <img src={qr} alt="QR" style={{ width: '100%', height: '100%' }} /> : <span className="mono" style={{ fontSize: 10, color: '#999' }}>…</span>}
              </div>
              <div className="mono" style={{ fontSize: 12, lineHeight: 1.5, opacity: .95 }}>Skanna för att<br />gå med direkt<br /><span style={{ opacity: .8 }}>{joinUrl}</span></div>
            </div>
            <CopyLinkButton pin={pin} />
          </div>

          <div style={{ background: '#F4F3EF', borderRadius: 24, padding: 24, display: 'flex', flexDirection: 'column', minHeight: 360 }}>
            <h2 style={{ fontSize: 24, fontWeight: 800, margin: '0 0 14px' }}>Spelare</h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 9, alignContent: 'flex-start', flex: 1, overflow: 'auto' }}>
              {players.length === 0 && <span className="mono" style={{ fontSize: 13, color: '#9A988E' }}>Väntar på att spelare ansluter…</span>}
              {players.map((p) => (
                <div key={p.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: '#fff', border: '1px solid rgba(0,0,0,.05)', borderRadius: 999, padding: '6px 14px 6px 6px', animation: 'qzPop .42s cubic-bezier(.2,1.3,.4,1) both' }}>
                  <Avatar avatar={p.avatar} initial={p.initial} color={p.color} size={24} />
                  <span style={{ fontSize: 14, fontWeight: 600 }}>{p.name}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <button onClick={onStart} disabled={players.length === 0 || !quiz.id} style={{ ...accentBtn, marginTop: 22, opacity: players.length === 0 || !quiz.id ? .5 : 1, animation: players.length > 0 ? 'qzBreathe 2.6s ease-in-out infinite' : 'none' }}>
          Starta spelet →
        </button>
      </div>
    </Card>
  );
}

export function HostCountdown({ n, paused }) {
  return (
    <Card wide={1060}>
      <div style={{ padding: '90px 38px', textAlign: 'center' }}>
        {paused ? <Tag color="#C62828">Pausad</Tag> : <Tag>Gör dig redo</Tag>}
        <div style={{ fontSize: 160, fontWeight: 900, color: '#00A58F', lineHeight: 1, marginTop: 16, animation: 'qzPop .4s ease both' }} key={n}>{n}</div>
        <p style={{ fontSize: 18, color: '#6E6C63', marginTop: 10 }}>Nästa fråga kommer strax…</p>
      </div>
    </Card>
  );
}

export function HostPreview({ question, qIndex, total, paused, muted }) {
  return (
    <Card>
      <div style={{ padding: '34px 38px 40px', textAlign: 'center' }}>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginBottom: 16 }}>
          <Tag>Fråga {qIndex + 1} / {total}</Tag>
          {question.double && <DoubleBadge />}
          {paused && <Tag color="#C62828">Pausad</Tag>}
        </div>
        {question.type === 'blur' && <BlurredImage src={question.image} max={300} />}
        <Media image={question.type === 'blur' ? null : question.image} video={question.video} id={question.key} paused={paused} muted={muted} max={300} />
        <h1 style={{ fontSize: 'clamp(28px,3.6vw,46px)', fontWeight: 800, letterSpacing: '-.025em', lineHeight: 1.12, margin: '6px auto', maxWidth: '20ch' }}>{question.text}</h1>
        <p className="mono" style={{ color: '#9A988E', marginTop: 18, letterSpacing: '.1em', textTransform: 'uppercase', fontSize: 12 }}>Gör dig redo att svara…</p>
      </div>
    </Card>
  );
}

export function HostQuestion({ qIndex, total, question, timeLeft, timeLimit, answeredCount, playerCount, paused, muted }) {
  const circ = 2 * Math.PI * 51;
  const offset = circ * (1 - timeLeft / timeLimit);
  return (
    <Card>
      <div style={{ padding: '26px 38px 34px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 20, marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="mono" style={{ fontSize: 12, letterSpacing: '.14em', textTransform: 'uppercase', color: '#fff', background: '#161616', padding: '9px 16px', borderRadius: 999 }}>
              Fråga {String(qIndex + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
            </span>
            {question.double && <DoubleBadge />}
            {paused && <Tag color="#C62828">Pausad</Tag>}
          </div>
          <span className="mono" style={{ fontSize: 13, color: '#6E6C63' }}>
            <strong key={answeredCount} style={{ display: 'inline-block', color: '#161616', fontSize: 16, animation: answeredCount > 0 ? 'qzBump .3s ease' : 'none' }}>{answeredCount}</strong> / {playerCount} har svarat
          </span>
          <div style={{ position: 'relative', width: 84, height: 84, flex: 'none' }}>
            <svg width="84" height="84" viewBox="0 0 118 118">
              <circle cx="59" cy="59" r="51" fill="none" stroke="#EEEBE4" strokeWidth="11" />
              <circle cx="59" cy="59" r="51" fill="none" stroke={timeLeft <= 5 ? '#EF5350' : '#00BFA5'} strokeWidth="11" strokeLinecap="round" transform="rotate(-90 59 59)" strokeDasharray={circ} strokeDashoffset={offset} style={{ transition: 'stroke-dashoffset .9s linear, stroke .4s ease' }} />
            </svg>
            <div key={timeLeft <= 5 ? timeLeft : 'calm'} className="mono" style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24, fontWeight: 700, color: timeLeft <= 5 ? '#C62828' : undefined, animation: timeLeft > 0 && timeLeft <= 5 ? 'qzBump .4s ease' : 'none' }}>{timeLeft}</div>
          </div>
        </div>

        {question.type === 'blur' && <BlurredImage src={question.image} endsAt={question.endsAt} timeLimit={timeLimit} paused={paused} max={340} />}
        <Media image={question.type === 'blur' ? null : question.image} video={question.video} id={question.key} paused={paused} muted={muted} max={190} />
        <h1 style={{ fontSize: 'clamp(22px,2.8vw,38px)', fontWeight: 800, letterSpacing: '-.025em', lineHeight: 1.1, textAlign: 'center', margin: '4px auto 14px', maxWidth: '22ch' }}>{question.text}</h1>
        {question.type === 'multi' && <p className="mono" style={{ textAlign: 'center', color: '#9A988E', fontSize: 12, marginBottom: 14, textTransform: 'uppercase', letterSpacing: '.1em' }}>Välj alla rätta svar</p>}
        {question.type === 'order' && <p className="mono" style={{ textAlign: 'center', color: '#6E6C63', fontSize: 14, marginBottom: 14 }}>Lägg dem i rätt ordning på mobilen</p>}
        {question.type === 'map' && <p className="mono" style={{ textAlign: 'center', color: '#6E6C63', fontSize: 14, marginBottom: 14 }}>Sätt din pin på mobilen, närmast vinner</p>}

        {question.type === 'map' ? (
          <WorldMap area={question.area} height={question.image || question.video ? 280 : 420} label="Karta" />
        ) : question.type === 'closest' ? (
          <div style={{ maxWidth: 620, margin: '14px auto 6px', animation: 'qzRise .38s ease both' }}>
            <p className="mono" style={{ textAlign: 'center', color: '#9A988E', fontSize: 12, textTransform: 'uppercase', letterSpacing: '.1em', marginBottom: 18 }}>
              Gissa på skalan — närmast vinner
            </p>
            <div style={{ height: 16, borderRadius: 8, background: 'linear-gradient(90deg,#3FA4F5,#00BFA5)' }} />
            <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 20, fontWeight: 700, marginTop: 10 }}>
              <span>{question.min}{question.unit ? ` ${question.unit}` : ''}</span>
              <span>{question.max}{question.unit ? ` ${question.unit}` : ''}</span>
            </div>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            {question.choices.map((c, i) => <OptionTile key={i} i={i} text={c} type={question.type} />)}
          </div>
        )}

      </div>
    </Card>
  );
}

export function HostResults({ question, distribution, leaderboard, onNext, isLast, answer, unit, guesses }) {
  const max = Math.max(1, ...(distribution && distribution.length ? distribution : [1]));
  const correctSet = Array.isArray(question.correct) ? new Set(question.correct) : new Set([question.correct]);
  const isTF = question.type === 'truefalse';
  const isClosest = question.type === 'closest';
  return (
    <Card>
      <div style={{ padding: '32px 38px 36px' }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <Tag>Resultat</Tag>{question.double && <DoubleBadge />}
        </div>
        <h2 style={{ fontSize: 26, fontWeight: 800, margin: '8px 0 20px' }}>{question.text}</h2>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: 26 }}>
          {question.type === 'map' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
              <MapResults area={question.area} answer={answer} place={question.place} guesses={guesses || []} />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
                {(guesses || []).slice(0, 3).map((g, i) => (
                  <div key={g.id} style={{ display: 'flex', alignItems: 'center', gap: 10, background: i === 0 ? 'rgba(0,191,165,.12)' : '#F4F3EF', borderRadius: 12, padding: '8px 12px' }}>
                    <Avatar avatar={g.avatar} initial={g.initial} color={g.color} size={28} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{i === 0 && '🎯 '}{g.name}</div>
                      <div className="mono" style={{ fontSize: 13, color: '#6E6C63' }}>{g.dist === 0 ? 'Mitt i prick!' : `${g.dist.toLocaleString('sv-SE')} km`}</div>
                    </div>
                  </div>
                ))}
              </div>
              {(!guesses || guesses.length === 0) && <p className="mono" style={{ color: '#6E6C63', fontSize: 14, textAlign: 'center', margin: 0 }}>Ingen hann sätta sin pin…</p>}
            </div>
          ) : question.type === 'order' ? (
            <OrderResults question={question} distribution={distribution} />
          ) : isClosest ? (
            <div>
              <div style={{ textAlign: 'center', marginBottom: 18 }}>
                <div className="mono" style={{ fontSize: 11, letterSpacing: '.14em', textTransform: 'uppercase', color: '#9A988E' }}>Rätt svar</div>
                <div className="mono" style={{ fontSize: 56, fontWeight: 700, color: '#00A58F', lineHeight: 1.1, animation: 'qzPop .5s ease both' }}>
                  {answer}{unit ? <span style={{ fontSize: 24, color: '#9A988E' }}> {unit}</span> : null}
                </div>
              </div>
              <GuessList guesses={guesses || []} show={(g) => (
                <>
                  <span className="mono" style={{ fontSize: 14 }}>{g.guess}{unit ? ` ${unit}` : ''}</span>
                  <span className="mono" style={{ fontSize: 12, color: '#9A988E', width: 70, textAlign: 'right' }}>{g.dist === 0 ? 'prick!' : `${g.dist} ifrån`}</span>
                </>
              )} />
            </div>
          ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {question.type === 'blur' && <Media image={question.image} max={260} />}
            {question.choices.map((c, i) => {
              const right = correctSet.has(i);
              const color = isTF ? (i === 0 ? '#00BFA5' : '#EF5350') : SHAPES[i].color;
              return (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 14, opacity: right ? 1 : 0.55, animation: right ? 'qzNudge .45s ease .7s both' : undefined }}>
                  <span style={{ width: 34, height: 34, borderRadius: 9, background: color, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none', color: '#fff', fontWeight: 800 }}>
                    {isTF ? (i === 0 ? '✓' : '✕') : <Shape index={i} size={20} />}
                  </span>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 15, fontWeight: 700, marginBottom: 4 }}>
                      <span>{c} {right && <span style={{ color: '#00A58F' }}>✓ rätt</span>}</span>
                      <span className="mono" style={{ color: '#6E6C63' }}>{distribution[i]}</span>
                    </div>
                    <div style={{ height: 12, borderRadius: 6, background: '#EEEBE4', overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${(distribution[i] / max) * 100}%`, background: right ? '#00BFA5' : 'rgba(0,0,0,.18)', borderRadius: 6, transformOrigin: 'left', animation: 'qzBar .6s ease both' }} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          )}

          <div style={{ background: '#F4F3EF', borderRadius: 20, padding: 20, maxHeight: 420, overflowY: 'auto' }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>Topplista</h3>
            {leaderboard.map((p, i) => (
              <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: i < leaderboard.length - 1 ? '1px solid rgba(0,0,0,.06)' : 'none' }}>
                <span className="mono" style={{ width: 18, color: '#9A988E' }}>{i + 1}</span>
                <Avatar avatar={p.avatar} initial={p.initial} color={p.color} size={26} />
                <span style={{ flex: 1, fontWeight: 600, fontSize: 14 }}>{p.name}{p.streak > 1 && <span title="streak" style={{ marginLeft: 6 }}>🔥{p.streak}</span>}</span>
                <span className="mono" style={{ fontWeight: 700 }}>{p.score}</span>
              </div>
            ))}
          </div>
        </div>
        <button onClick={onNext} style={{ ...accentBtn, marginTop: 24 }}>{isLast ? 'Visa vinnaren →' : 'Nästa fråga →'}</button>
      </div>
    </Card>
  );
}

export function HostWinner({ podium, onRestart, onNewGame }) {
  const order = [1, 0, 2];
  const heights = { 0: 150, 1: 110, 2: 86 };
  return (
    <Card>
      <div style={{ padding: '40px 38px 44px', textAlign: 'center', position: 'relative', overflow: 'hidden' }}>
        {Array.from({ length: 14 }).map((_, i) => (
          <span key={i} style={{ position: 'absolute', top: -20, left: `${(i * 7) % 100}%`, width: 8, height: 14, background: ['#EF5350', '#3FA4F5', '#FFAE38', '#00BFA5'][i % 4], animation: `qzConfetti ${2 + (i % 5) * .4}s linear ${i * .15}s infinite` }} />
        ))}
        <Tag>Spelet är slut</Tag>
        <h1 style={{ fontSize: 44, fontWeight: 900, letterSpacing: '-.03em', margin: '8px 0 30px', animation: 'qzPop .5s ease .95s both' }}>🏆 {podium[0] && podium[0].name} vinner!</h1>
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: 18 }}>
          {order.map((rank) => {
            const p = podium[rank];
            if (!p) return null;
            const riseDelay = (2 - rank) * 250;
            return (
              <div key={p.id} style={{ width: 150, animation: 'qzRise .5s ease both', animationDelay: `${riseDelay}ms` }}>
                <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 8, animation: 'qzPop .45s ease both', animationDelay: `${riseDelay + 280}ms` }}>
                  <Avatar avatar={p.avatar} initial={p.initial} color={p.color} size={54} />
                </div>
                <div style={{ fontWeight: 700 }}>{p.name}</div>
                <div className="mono" style={{ color: '#6E6C63', marginBottom: 8 }}>{p.score} p</div>
                <div style={{ height: heights[rank], borderRadius: '12px 12px 0 0', background: rank === 0 ? 'linear-gradient(180deg,#00C9AC,#00A58F)' : '#E0DED6', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: 10, fontWeight: 900, fontSize: 24, color: rank === 0 ? '#fff' : '#9A988E' }}>{rank + 1}</div>
              </div>
            );
          })}
        </div>
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 30, flexWrap: 'wrap' }}>
          <button onClick={onRestart} style={{ ...accentBtn, width: 'auto', padding: '16px 26px' }}>Spela igen ↺</button>
          <button onClick={onNewGame} style={{ ...accentBtn, width: 'auto', padding: '16px 26px', background: '#fff', color: '#161616', border: '1px solid rgba(0,0,0,.14)', boxShadow: 'none' }}>Nytt spel (rensa spelare)</button>
        </div>
      </div>
    </Card>
  );
}
