// Builds the terminal-style profile cards (neofetch, projects, languages, activity) in light and dark from public GitHub data.
// Run: GITHUB_TOKEN=... node scripts/build-stats.mjs <outDir> [username]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const OUT = process.argv[2] || "out";
const USER = process.argv[3] || process.env.GITHUB_REPOSITORY_OWNER || "w1tneess";
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";
// Dark and light panels matching the README hero and skyline (#0a0a0a / #fafafa, hairline border).
const THEMES = {
  dark: { text: "#f0f0f0", muted: "#8f8f8f", border: "#f0f0f01a", bg: "#0a0a0a" },
  light: { text: "#0a0a0a", muted: "#5c5c5c", border: "#0a0a0a1a", bg: "#fafafa" },
};
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const headers = { "User-Agent": "profile-stats", ...(process.env.GITHUB_TOKEN && { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` }) };
const LEVEL = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
// One GraphQL call for everything. privacy:PUBLIC keeps private repos out even if a broader token is used.
const QUERY = `query($l:String!){user(login:$l){createdAt followers{totalCount} following{totalCount}
  pinnedItems(first:6,types:REPOSITORY){nodes{...on Repository{name}}}
  repositories(first:100,ownerAffiliations:OWNER,isFork:false,privacy:PUBLIC,orderBy:{field:PUSHED_AT,direction:DESC}){totalCount nodes{
    name description url homepageUrl stargazerCount primaryLanguage{name color} languages(first:10){edges{size node{name color}}}}}
  contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{date contributionCount contributionLevel}}}}}}`;

async function collect() {
  const r = await fetch("https://api.github.com/graphql", { method: "POST", headers, body: JSON.stringify({ query: QUERY, variables: { l: USER } }) });
  if (!r.ok) throw new Error(`GraphQL: HTTP ${r.status}`);
  const j = await r.json(), u = j.data?.user;
  if (j.errors || !u) throw new Error(`GraphQL: ${JSON.stringify(j.errors ?? j)}`);
  const repos = u.repositories.nodes, langs = {};
  for (const repo of repos) for (const { size, node } of repo.languages.edges) (langs[node.name] ??= { n: 0, color: node.color || "#8b949e" }).n += size;
  const pinned = u.pinnedItems.nodes.map((p) => p.name);
  const projects = (pinned.length ? pinned.map((n) => repos.find((x) => x.name === n)).filter(Boolean) : [...repos].sort((x, y) => y.stargazerCount - x.stargazerCount)).slice(0, 6);
  const cal = u.contributionsCollection.contributionCalendar;
  return {
    calendar: { total: cal.totalContributions, weeks: cal.weeks.map((w) => w.contributionDays.map((d) => ({ date: d.date, n: d.contributionCount, lvl: LEVEL[d.contributionLevel] ?? 0 }))) },
    langs: Object.entries(langs).map(([l, v]) => [l, v.n, v.color]).sort((x, y) => y[1] - x[1]),
    projects,
    user: { created: u.createdAt.slice(0, 10), followers: u.followers.totalCount, following: u.following.totalCount, repos: u.repositories.totalCount, stars: repos.reduce((s, x) => s + x.stargazerCount, 0) },
  };
}

// ---- shared helpers ----
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (iso) => new Date(`${iso}T00:00:00Z`);
const fmt = (iso) => `${MONTHS[day(iso).getUTCMonth()]} ${day(iso).getUTCDate()}`;
const f1 = (n) => n.toFixed(1);
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, k) => `#${hex(a).map((x, i) => Math.round(x + (hex(b)[i] - x) * k).toString(16).padStart(2, "0")).join("")}`;

function streaks(days) {
  let longest = 0, run = 0;
  for (const d of days) { run = d.n > 0 ? run + 1 : 0; longest = Math.max(longest, run); }
  let i = days.length - 1;
  if (i >= 0 && days[i].n === 0) i--; // today may simply not have commits yet
  let current = 0;
  while (i >= 0 && days[i].n > 0) { current++; i--; }
  return { longest, current };
}
{ const s = streaks([1, 1, 0, 1, 1, 1, 0].map((n) => ({ n }))); if (s.longest !== 3 || s.current !== 3) throw new Error("streaks self-check failed"); }

// ---- neofetch: ASCII portrait of the avatar beside a system-info block ----
// Every glyph gets an explicit x, so columns and dot leaders line up whatever monospace font the viewer has.
const PROFILE = {
  name: "Advaita Chandra", role: "Student", location: "India", about: "you know who I am.",
  contact: [["GitHub", "github.com/w1tneess"], ["Website", "advaitachandra.in"], ["X", "@w1tneess_"]],
};
const ACCENT = {
  dark: { key: "#58a6ff", prompt: "#3fb950", swatch: ["#484f58", "#f85149", "#3fb950", "#d29922", "#58a6ff", "#bc8cff", "#39c5cf", "#f0f0f0"] },
  light: { key: "#0969da", prompt: "#1a7f37", swatch: ["#0a0a0a", "#cf222e", "#1a7f37", "#9a6700", "#0969da", "#8250df", "#1b7c83", "#d0d7de"] },
};
const RAMP = " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$";
const PORTRAIT = JSON.parse(readFileSync(new URL("../assets/portrait.json", import.meta.url), "utf8"));

function uptime(created, today) {
  const [a, b] = [day(created), day(today)];
  let m = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth() - (b.getUTCDate() < a.getUTCDate() ? 1 : 0);
  if (m < 1) return "less than a month";
  const y = Math.floor(m / 12); m %= 12;
  return [y && `${y} year${y > 1 ? "s" : ""}`, m && `${m} month${m > 1 ? "s" : ""}`].filter(Boolean).join(", ");
}
if (uptime("2025-01-20", "2026-12-02") !== "1 year, 10 months" || uptime("2026-11-20", "2026-12-02") !== "less than a month") throw new Error("uptime self-check failed");

// segs: [[text, colour], ...] laid out on a fixed grid starting at x.
const mono = (x, y, cw, segs, attrs = "") => {
  const chars = [...segs.map(([s]) => s).join("")];
  return `<text x="${chars.map((_, i) => f1(x + i * cw)).join(" ")}" y="${y}" xml:space="preserve"${attrs}>${segs.map(([s, c]) => `<tspan fill="${c}">${esc(s)}</tspan>`).join("")}</text>`;
};

function portraitRows(x0, y0) {
  const { cw: CW, lh: LH } = PORTRAIT, q = (v) => Math.round(v / 17).toString(16); // 4-bit colour keeps runs long and the file small
  return PORTRAIT.cells.map((row, y) => {
    const cells = row.match(/.{8}/g).map((h) => {
      const [r, g, b, l] = hex(`#${h}`).concat(parseInt(h.slice(6), 16));
      const ch = l < 38 ? " " : RAMP[Math.min(RAMP.length - 1, Math.floor(((l - 38) / 218) * RAMP.length))]; // drop the dark backdrop
      // The portrait always sits on a dark screen, so lift every colour to a readable brightness.
      const top = Math.max(r, g, b, 1), want = 150 + l / 2.6;
      const [cr, cg, cb] = [r, g, b].map((v) => Math.min(255, (v * want) / top));
      return [ch, `#${q(cr)}${q(cg)}${q(cb)}`];
    });
    const segs = [];
    for (const [ch, c] of cells) {
      const last = segs[segs.length - 1];
      if (last && (last[1] === c || ch === " ")) last[0] += ch; else segs.push([ch, c]);
    }
    return mono(x0, f1(y0 + y * LH), CW, segs, ` font-size="${f1(LH * 1.05)}" font-weight="700" class="m" style="animation-delay:${y * 15}ms"`);
  }).join("");
}

function neofetchCard(t, mode, { user, langs, calendar }) {
  const a = { ...ACCENT[mode] }, CW = 8.4, LH = 20, PAD = 40;
  const days = calendar.weeks.flat(), today = days[days.length - 1].date;
  const { current, longest } = streaks(days);
  const host = `${USER}@github`, n = (v) => Number(v).toLocaleString("en-US");
  const SP = 14, PW = PORTRAIT.cols * PORTRAIT.cw + SP * 2, PH = PORTRAIT.rows * PORTRAIT.lh + SP * 2;
  const IX = PAD + PW + 40, COLS = Math.floor((1200 - PAD - IX) / CW);
  const lead = (k, v, w) => [[". ", t.muted], [`${k}: `, a.key], [`${".".repeat(Math.max(1, w - k.length - String(v).length - 5))} `, t.muted], [String(v), t.text]];
  const head = (h) => [[". ", t.muted], [h, a.key], [` ${"─".repeat(COLS - h.length - 3)}`, t.border]];
  const half = Math.floor((COLS - 3) / 2);
  const pair = (k1, v1, k2, v2) => [...lead(k1, v1, half), [" │ ", t.border], ...lead(k2, v2, half).slice(1)];
  const lines = [
    [[host, a.key], [` ${"─".repeat(COLS - host.length - 1)}`, t.border]],
    lead("Name", PROFILE.name, COLS), lead("Role", PROFILE.role, COLS), lead("Location", PROFILE.location, COLS),
    lead("Uptime", `${uptime(user.created, today)} on GitHub`, COLS), lead("Languages", langs.slice(0, 4).map(([l]) => l).join(", "), COLS),
    null, head("About"), [["  ", t.muted], [PROFILE.about, t.text]],
    null, head("Contact"), ...PROFILE.contact.map(([k, v]) => lead(k, v, COLS)),
    null, head("GitHub Stats"),
    pair("Repos", n(user.repos), "Stars", n(user.stars)), pair("Followers", n(user.followers), "Following", n(user.following)),
    pair("Contributions", n(calendar.total), "Active days", n(days.filter((d) => d.n > 0).length)),
    pair("Streak", `${current}d`, "Best streak", `${longest}d`),
  ];
  const top = PAD + 64, H2 = Math.max(top + lines.length * LH + 104, top + PH + 70);
  const info = lines.map((l, i) => (l ? mono(IX, top + i * LH, CW, l, ` class="m" style="animation-delay:${400 + i * 45}ms"`) : "")).join("");
  const sy = top + lines.length * LH + 4;
  const swatches = a.swatch.map((c, i) => `<rect x="${f1(IX + i * CW * 3)}" y="${sy}" width="${f1(CW * 3)}" height="14" fill="${c}"/>`).join("");
  const prompt = [[host, a.prompt], [":", t.muted], ["~", a.key], ["$ ", t.muted]];
  const cmdX = PAD + prompt.reduce((s, [p]) => s + p.length, 0) * CW;
  const py = Math.max(top - 14, top - 14 + (lines.length * LH - PH) / 2); // screen top
  const endY = H2 - PAD + 4;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${H2}" viewBox="0 0 1200 ${H2}" font-family="${MONO}" font-size="14" role="img" aria-label="neofetch for ${host}: ${esc(PROFILE.name)}, ${esc(PROFILE.role)}. ${n(calendar.total)} contributions in the last year, current streak ${current} days.">
<style>.m{animation:up .5s cubic-bezier(.22,1,.36,1) both}@keyframes up{from{opacity:0;transform:translateY(4px)}}.type{animation:type .9s steps(8) .15s both;transform-origin:right}@keyframes type{from{transform:scaleX(1)}to{transform:scaleX(0)}}.cur{animation:blink 1.1s steps(1) infinite}@keyframes blink{50%{opacity:0}}@media (prefers-reduced-motion:reduce){.m,.type,.cur{animation:none}.type{display:none}}</style>
<rect x=".5" y=".5" width="1199" height="${H2 - 1}" rx="16" fill="${t.bg}" stroke="${t.border}"/>
${mono(PAD, PAD + 8, CW, [...prompt, ["neofetch", t.text]])}<rect class="type" x="${f1(cmdX - 1)}" y="${PAD - 8}" width="${f1(CW * 8 + 2)}" height="22" fill="${t.bg}"/>
<clipPath id="scr"><rect x="${PAD}" y="${f1(py)}" width="${f1(PW)}" height="${f1(PH)}" rx="12"/></clipPath>
<g class="m"><rect x="${PAD}" y="${f1(py)}" width="${f1(PW)}" height="${f1(PH)}" rx="12" fill="#07090d"/><image href="${PORTRAIT.photo}" x="${PAD + SP}" y="${f1(py + SP - PORTRAIT.lh * 0.8)}" width="${f1(PW - SP * 2)}" height="${f1(PH - SP * 2)}" preserveAspectRatio="none" opacity=".34" clip-path="url(#scr)"/><rect x="${PAD + .5}" y="${f1(py + .5)}" width="${f1(PW - 1)}" height="${f1(PH - 1)}" rx="12" fill="none" stroke="${t.border}"/></g>
${portraitRows(PAD + SP, py + SP)}${info}<g class="m" style="animation-delay:${400 + lines.length * 45}ms">${swatches}</g>
${mono(PAD, endY, CW, prompt)}<rect class="cur" x="${f1(cmdX)}" y="${endY - 12}" width="${f1(CW)}" height="16" fill="${t.text}"/>
</svg>`;
}

// ---- terminal windows: projects, languages, activity ----
const STYLE = `<style>.m{animation:up .5s cubic-bezier(.22,1,.36,1) both}@keyframes up{from{opacity:0;transform:translateY(4px)}}.grow{animation:gr 1s cubic-bezier(.22,1,.36,1) both}@keyframes gr{from{transform:scaleX(0)}}.cur{animation:blink 1.1s steps(1) infinite}@keyframes blink{50%{opacity:0}}@media (prefers-reduced-motion:reduce){.m,.grow,.cur{animation:none}}</style>`;
const cut = (s, n) => { const c = [...(s || "")]; return c.length > n ? `${c.slice(0, n - 1).join("")}…` : c.join(""); };
{ if (cut("héllo wörld", 5) !== "héll…" || cut(null, 3) !== "") throw new Error("cut self-check failed"); }
const term = (t, mode, h, cmd, label, body) => {
  const a = ACCENT[mode];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${h}" viewBox="0 0 1200 ${h}" font-family="${MONO}" font-size="14" role="img" aria-label="${esc(label)}">${STYLE}
<rect x=".5" y=".5" width="1199" height="${h - 1}" rx="16" fill="${t.bg}" stroke="${t.border}"/>
<circle cx="36" cy="32" r="6" fill="#ff5f56"/><circle cx="56" cy="32" r="6" fill="#ffbd2e"/><circle cx="76" cy="32" r="6" fill="#27c93f"/>
<line x1="0" x2="1200" y1="56.5" y2="56.5" stroke="${t.border}"/>
${mono(40, 92, 8.4, [["$ ", a.prompt], [cmd, t.text]])}<rect class="cur" x="${f1(40 + (cmd.length + 3) * 8.4)}" y="79" width="8.4" height="16" fill="${t.text}"/>${body}</svg>`;
};

// Language colours like PowerShell's navy vanish on dark cards; nudge them toward readable.
const readable = (c, mode) => { const [r, g, b] = hex(c), l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; return mode === "dark" && l < 0.25 ? mix(c, "#ffffff", 0.45) : mode === "light" && l > 0.8 ? mix(c, "#000000", 0.35) : c; };

function projectsCard(t, mode, { projects }) {
  const a = ACCENT[mode], RH = 46, Y = 136;
  const rows = projects.map((p, i) => {
    const y = Y + i * RH, lang = p.primaryLanguage || { name: "", color: t.muted };
    return `<g class="m" style="animation-delay:${150 + i * 70}ms">${i ? `<line x1="40" x2="1160" y1="${y - 28}" y2="${y - 28}" stroke="${t.border}"/>` : ""}
${mono(40, y, 8.4, [["drwx", t.muted]])}<rect x="98" y="${y - 11}" width="12" height="12" rx="3" fill="${readable(lang.color || "#8b949e", mode)}"><title>${esc(lang.name)}</title></rect>
${mono(124, y, 8.4, [[`${cut(p.name, 24)}/`, a.key]])}${mono(368, y, 8.4, [[cut(p.description, 82), t.muted]])}
<text x="1160" y="${y}" text-anchor="end" fill="${a.prompt}">★ ${p.stargazerCount}</text></g>`;
  }).join("");
  return term(t, mode, Y + Math.max(1, projects.length) * RH - 10, "ls ~/projects", `Projects: ${projects.map((p) => p.name).join(", ")}`, rows);
}

function langsCard(t, mode, { langs }) {
  const top = langs.slice(0, 6), total = langs.reduce((s, [, n]) => s + n, 0) || 1, RH = 40, Y = 136, BX = 300, BW = 760;
  const rows = top.map(([l, n, raw], i) => {
    const y = Y + i * RH, pct = (n / total) * 100, color = readable(raw, mode);
    return `<g class="m" style="animation-delay:${150 + i * 70}ms"><rect x="40" y="${y - 11}" width="12" height="12" rx="3" fill="${color}"/>${mono(64, y, 8.4, [[cut(l, 24), t.text]])}
<rect x="${BX}" y="${y - 9}" width="${BW}" height="8" rx="4" fill="${t.border}"/><rect class="grow" style="transform-origin:${BX}px 0;animation-delay:${250 + i * 70}ms" x="${BX}" y="${y - 9}" width="${f1(Math.max(8, (BW * pct) / 100))}" height="8" rx="4" fill="${color}"/>
<text x="1160" y="${y}" text-anchor="end" fill="${t.muted}">${pct.toFixed(1)}%</text></g>`;
  }).join("");
  return term(t, mode, Y + top.length * RH, "cat languages.txt", `Top languages: ${top.map(([l, n]) => `${l} ${((n / total) * 100).toFixed(1)}%`).join(", ")}`, rows);
}

function activityCard(t, mode, { calendar }) {
  const GREEN = mode === "dark" ? ["#161b22", "#0e4429", "#006d32", "#26a641", "#39d353"] : ["#ebedf0", "#9be9a8", "#40c463", "#30a14e", "#216e39"];
  const weeks = calendar.weeks.slice(-26), S = 22, G = 5, X = 40, Y = 146;
  const cells = weeks.map((w, u) => w.map((d) => `<rect class="m" style="animation-delay:${u * 18}ms" x="${X + u * (S + G)}" y="${Y + day(d.date).getUTCDay() * (S + G)}" width="${S}" height="${S}" rx="4" fill="${GREEN[d.lvl]}"><title>${d.n} on ${fmt(d.date)}</title></rect>`).join("")).join("");
  const months = weeks.map((w, u) => (u === 0 || day(w[0].date).getUTCMonth() !== day(weeks[u - 1][0].date).getUTCMonth()) && u < 25
    ? `<text x="${X + u * (S + G)}" y="${Y - 12}" font-size="12" fill="${t.muted}">${MONTHS[day(w[0].date).getUTCMonth()]}</text>` : "").join("");
  const { current, longest } = streaks(calendar.weeks.flat());
  const RX = X + 26 * (S + G) + 70, plural = (n) => `${n} day${n === 1 ? "" : "s"}`, GB = Y + 7 * (S + G);
  const stat = (i, k, v) => `<g class="m" style="animation-delay:${400 + i * 80}ms"><text x="${RX}" y="${Y + 8 + i * 62}" font-size="12" letter-spacing="2" fill="${t.muted}">${k}</text><text x="${RX}" y="${Y + 38 + i * 62}" font-size="26" font-weight="700" fill="${t.text}">${esc(v)}</text></g>`;
  const legend = GREEN.map((c, i) => `<rect x="${X + 44 + i * 18}" y="${GB + 8}" width="12" height="12" rx="3" fill="${c}"/>`).join("");
  return term(t, mode, GB + 48, "git log --since=26.weeks", `Contributions over the last 26 weeks. Current streak ${plural(current)}, longest ${plural(longest)}, ${calendar.total} contributions in the last year.`,
    `${months}${cells}${stat(0, "STREAK", plural(current))}${stat(1, "LONGEST", plural(longest))}${stat(2, "CONTRIBUTIONS · LAST YEAR", calendar.total.toLocaleString("en-US"))}
<text x="${X}" y="${GB + 18}" font-size="12" fill="${t.muted}">less</text>${legend}<text x="${X + 140}" y="${GB + 18}" font-size="12" fill="${t.muted}">more</text>`);
}

const data = await collect();
mkdirSync(OUT, { recursive: true });
for (const [mode, t] of Object.entries(THEMES)) {
  const cards = { neofetch: neofetchCard, projects: projectsCard, languages: langsCard, activity: activityCard };
  for (const [name, card] of Object.entries(cards)) writeFileSync(`${OUT}/${name}-${mode}.svg`, card(t, mode, data));
}
console.log(data.projects.map((p) => p.name).join(","), "|", data.langs.slice(0, 6).map(([l]) => l).join(","));
