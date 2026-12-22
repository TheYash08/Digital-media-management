// "Night Line": a 12-second sample ad, drawn in code so the public site needs no
// video file. v2 really fixes the two notes left on v1: the train arrives
// sooner, and the title sits where it can be read.
export const FILM_SECONDS = 12;
export const FILM_NAME = 'Night Line, 12s';

export const FILM_NOTES = [
  { id: 'n1', at: 1.6, who: 'Meera', role: 'Client', text: 'Can the train come in sooner? The first three seconds are empty.' },
  { id: 'n2', at: 6.4, who: 'Rahul', role: 'Editor', text: 'Holding this shot until the lamp passes, then cutting.' },
  { id: 'n3', at: 10.2, who: 'Meera', role: 'Client', text: 'Title gets lost against the hills. Could it sit higher?' }
];

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (x) => { const c = clamp(x); return c * c * (3 - 2 * c); };
const n = (x) => Math.round(x * 10) / 10;

const STARS = Array.from({ length: 46 }, (_, i) => [(i * 317) % 1280, (i * 173) % 300, 0.6 + ((i * 7) % 10) / 9]);

const hills = (shift, base, amp, seed) => {
  let d = `M-60 720 L-60 ${base}`;
  for (let x = -60; x <= 1400; x += 40) {
    const p = x + shift;
    d += ` L${x} ${n(base - amp * (0.55 + 0.45 * Math.sin(p / 190 + seed)) - amp * 0.35 * Math.sin(p / 71 + seed * 2.3))}`;
  }
  return `${d} L1400 720Z`;
};

const viaduct = (shift, y) => {
  const step = 132;
  const off = ((shift % step) + step) % step;
  let s = `<rect x="-20" y="${y}" width="1320" height="16" fill="#0A0716"/><rect x="-20" y="${y - 5}" width="1320" height="3" fill="#6D4BB8" opacity=".55"/>`;
  for (let x = -step - off; x < 1420; x += step) {
    s += `<path d="M${n(x)} ${y + 14}h${step}v220h-22v-130a44 50 0 0 0-88 0v130h-22z" fill="#0A0716"/>`;
  }
  return s;
};

const train = (x, y) => {
  let s = `<g transform="translate(${n(x)} ${y})">`;
  // Engine, nose to the left, with its beam.
  s += '<path d="M8 34 L-420 78 L-420 -30 Z" fill="url(#beam)"/>';
  s += '<path d="M0 46 V26 Q2 4 30 2 H176 V46 Z" fill="#241A3F"/><rect x="22" y="12" width="34" height="13" rx="4" fill="#CBB6FF"/><circle cx="9" cy="34" r="5" fill="#FFF6E2"/><rect x="0" y="38" width="176" height="3" fill="#A78BFA"/>';
  for (let c = 0; c < 6; c += 1) {
    const cx = 184 + c * 204;
    s += `<rect x="${cx}" y="0" width="196" height="46" rx="5" fill="#1C1433"/><rect x="${cx}" y="38" width="196" height="3" fill="#A78BFA"/>`;
    for (let w = 0; w < 7; w += 1) s += `<rect x="${cx + 13 + w * 25}" y="11" width="17" height="17" rx="3" fill="${(c * 7 + w * 3) % 5 === 0 ? '#3A2C63' : '#FFD9A3'}"/>`;
  }
  return `${s}</g>`;
};

const night = (t, pan, moonX) => {
  let s = '<rect width="1280" height="720" fill="url(#sky)"/>';
  STARS.forEach(([x, y, r], i) => { s += `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" opacity="${n(0.35 + 0.3 * Math.sin(t * 1.6 + i))}"/>`; });
  s += `<circle cx="${moonX}" cy="176" r="190" fill="url(#halo)"/><circle cx="${moonX}" cy="176" r="50" fill="#F3EDFF"/><circle cx="${moonX + 15}" cy="166" r="9" fill="#D9CCF7"/><circle cx="${moonX - 14}" cy="190" r="6" fill="#D9CCF7"/>`;
  s += `<path d="${hills(pan * 0.25, 430, 120, 1.2)}" fill="#3B2473"/><path d="${hills(pan * 0.5, 510, 92, 3.4)}" fill="#25174D"/>`;
  return s;
};

const front = (pan) => `<path d="${hills(pan * 1.5, 676, 60, 5.1)}" fill="#07050F"/><rect y="560" width="1280" height="160" fill="url(#mist)"/>`;

const carriage = (t) => {
  let s = '<rect width="1280" height="720" fill="#0C0818"/><g clip-path="url(#win)"><rect x="330" y="110" width="860" height="460" fill="url(#sky)"/>';
  s += `<path d="${hills(t * 420, 470, 90, 2.2)}" fill="#2B1A59"/><path d="${hills(t * 900, 560, 70, 0.4)}" fill="#120B28"/>`;
  for (let i = 0; i < 4; i += 1) {
    const x = 1500 - (((t - 5) * 900 + i * 520) % 2080);
    s += `<rect x="${n(x)}" y="250" width="150" height="7" rx="4" fill="#FFE1B0" opacity=".85"/><rect x="${n(x + 60)}" y="330" width="240" height="4" rx="2" fill="#B79BFF" opacity=".5"/>`;
  }
  s += '</g><rect x="330" y="110" width="860" height="460" rx="46" fill="none" stroke="#2C2050" stroke-width="22"/>';
  const lamp = clamp(1 - Math.abs(t - 6.5) / 0.9);
  // A passenger looking out, lit when the lamp goes by.
  s += '<path d="M250 720 C250 560 300 500 392 486 L404 452 C360 430 344 380 356 330 C368 276 416 250 466 262 C520 274 546 318 540 366 L556 398 L536 410 C536 446 520 468 484 466 L484 492 C560 512 604 580 610 720 Z" fill="#06040D"/>';
  s += `<path d="M540 366 L556 398 L536 410 C536 446 520 468 484 466 L484 492 C560 512 604 580 610 720" fill="none" stroke="#FFD9A3" stroke-width="5" opacity="${n(0.25 + 0.75 * lamp)}"/>`;
  s += `<rect width="1280" height="720" fill="#FFD9A3" opacity="${Math.round(lamp * 90) / 1000}"/>`;
  return s;
};

// The inside of an <svg viewBox="0 0 1280 720"> at `t` seconds.
export const filmFrame = (t, version = 2, font = "'Host Grotesk', Arial, sans-serif") => {
  const fixed = version >= 2;
  let s = '<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0B0820"/><stop offset=".5" stop-color="#34196B"/><stop offset=".8" stop-color="#8354D6"/></linearGradient>'
    + '<radialGradient id="halo"><stop offset="0" stop-color="#CDB8FF" stop-opacity=".6"/><stop offset="1" stop-color="#CDB8FF" stop-opacity="0"/></radialGradient>'
    + '<linearGradient id="beam" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#FFF1D0" stop-opacity=".6"/><stop offset="1" stop-color="#FFF1D0" stop-opacity="0"/></linearGradient>'
    + '<linearGradient id="mist" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6B45BD" stop-opacity="0"/><stop offset="1" stop-color="#8E6BE0" stop-opacity=".35"/></linearGradient>'
    + '<clipPath id="win"><rect x="330" y="110" width="860" height="460" rx="46"/></clipPath></defs>';
  if (t < 5) {
    const pan = t * 34;
    const arrive = fixed ? 0.3 : 3.1;
    s += night(t, pan, 930 - t * 6) + viaduct(pan, 470) + train(1310 - Math.max(0, t - arrive) * 330, 424) + front(pan);
    s += `<rect width="1280" height="720" fill="#000" opacity="${n(1 - ease(t / 0.7))}"/>`;
  } else if (t < 8.5) {
    s += carriage(t);
  } else {
    const k = t - 8.5;
    const pan = 400 + k * 26;
    s += night(t, pan, 640) + viaduct(pan, 520) + train(420 - k * 250, 474) + front(pan);
    const a = ease((k - 0.5) / 0.7);
    s += fixed
      ? `<g opacity="${n(a)}" text-anchor="middle" font-family="${font}"><text x="640" y="${n(352 - 14 * a)}" fill="#fff" font-size="124" font-weight="600" letter-spacing="-5">Night Line</text><text x="640" y="398" fill="#E9E1FF" font-size="28">Sleep through the Ghats</text></g>`
      : `<g opacity="${n(a)}" text-anchor="middle" font-family="${font}"><text x="640" y="604" fill="#8D6FD0" font-size="84" font-weight="600" letter-spacing="-3">Night Line</text><text x="640" y="642" fill="#7B60B8" font-size="24">Sleep through the Ghats</text></g>`;
    s += `<rect width="1280" height="720" fill="#000" opacity="${n(ease((t - 11.6) / 0.4))}"/>`;
  }
  return s;
};
