// Writes the crawlable match-hub pages, one per language, from the texts below:
//   /world-chess-championship-2026/          (en, also x-default)
//   /sv/schack-vm-2026/                      (sv)
// Each page carries its own title, description, hreflang links, Open Graph tags and structured data,
// and the app mounts on top of it. The sitemap is written from the same list. The pages are generated before `npm run dev`
// and `npm run build` and are git-ignored, and so are the pages at retired addresses, which only lead to the English one; run `npm run match-pages` after changing a text to refresh the committed sitemap. Paths and titles must also match src/live/routes.ts.
// The table of games comes from public/match/wcc2026.json (scripts/build-match-archive.mjs).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SITE = 'https://shadowbook.godvig.com';
const REPO = 'https://github.com/godvig/shadowbook';
/** Date of the last change to the page texts, for the sitemap. */
const LASTMOD = '2026-12-30';

const { games: GAMES } = JSON.parse(readFileSync(new URL('../public/match/wcc2026.json', import.meta.url), 'utf8'));
const NAMES = { gukesh: 'Gukesh', sindarov: 'Sindarov' };
const RESULTS = { '1-0': '1–0', '0-1': '0–1', '1/2-1/2': '½–½' };

/** @type {import('./match-pages.d.mts').MatchPage[]} */
export const PAGES = [
  {
    lang: 'en',
    label: 'English',
    path: '/world-chess-championship-2026/',
    ogLocale: 'en_US',
    title: 'Sindarov beat Gukesh 7½–5½: World Chess Championship 2026',
    description:
      'Javokhir Sindarov took the world chess title from Gukesh, 7½–5½ in Geneva in 2026. Replay all 13 games with engine marks and spar their openings. Free.',
    ogTitle: 'Sindarov beat Gukesh 7½–5½: all 13 games on Shadowbook',
    ogImageAlt: 'A dark pawn in a spotlight between the names Gukesh and Sindarov.',
    eventName: 'FIDE World Chess Championship 2026: Gukesh vs Sindarov',
    heading: 'World Chess Championship 2026: Sindarov beat Gukesh 7½–5½',
    intro: [
      'Javokhir Sindarov of Uzbekistan won the 2026 World Chess Championship in Geneva, 7½–5½ against the defending champion, Gukesh Dommaraju of India. The match of up to 14 classical games began on 24 November and was decided by the draw in game 13 on 10 December.',
      'Every game is still here, with its moves, clocks and engine marks. Replay it, play on from any position against a bot that opens like either player, or spar the opening yourself.',
    ],
    games: { heading: 'The 13 games', columns: ['Game', 'White', 'Black', 'Result', 'Opening'] },
    howHeading: 'What you can do here',
    how: [
      ['Review a game', ': the moves with their clocks, an evaluation bar and graph, and marks on the mistakes.'],
      ['Spar the opening', ": start where the game left the bot's book. The bot opens like Gukesh or Sindarov, then plays like a strong human."],
      ['Train the opening', ': add it to your own Library and repeat it until it sticks.'],
    ],
    faqHeading: 'Questions',
    faq: [
      [
        'Who won the 2026 World Chess Championship?',
        'Javokhir Sindarov, with three wins, one loss and nine draws against Gukesh Dommaraju, who had held the title since 2024.',
      ],
      [
        'Why were only 13 of the 14 games played?',
        'The first player to 7½ points won the title. The draw in game 13 gave Sindarov the last half point, so game 14, planned for 11 December, was not needed.',
      ],
      [
        'Do I need an account?',
        'No. If you predicted or chatted during the match, you can log in with Lichess to download or delete what Shadowbook stores about you.',
      ],
      ['Is it free?', 'Yes, and there are no ads. Visits are counted anonymously, without cookies. The code is open source.'],
      ['Is this an official FIDE site?', 'No. Shadowbook is an independent fan project and is not affiliated with FIDE.'],
    ],
    homeLink: "Spar against anyone's openings",
    sourceLink: 'Source on GitHub',
  },
  {
    lang: 'sv',
    label: 'Svenska',
    path: '/sv/schack-vm-2026/',
    ogLocale: 'sv_SE',
    title: 'Schack-VM 2026: Sindarov slog Gukesh med 7½–5½',
    description:
      'Javokhir Sindarov tog VM-titeln i schack från Gukesh, 7½–5½ i Genève. Spela upp alla 13 partier med datoranalys och spela öppningarna själv. Gratis.',
    ogTitle: 'Schack-VM 2026: Sindarov slog Gukesh, alla 13 partier',
    ogImageAlt: 'En mörk bonde i strålkastarljus mellan namnen Gukesh och Sindarov.',
    eventName: 'Schack-VM 2026: Gukesh mot Sindarov',
    heading: 'Schack-VM 2026: Sindarov slog Gukesh med 7½–5½',
    intro: [
      'Javokhir Sindarov från Uzbekistan vann världsmästerskapet i schack 2026 i Genève, med 7½–5½ mot den regerande världsmästaren Gukesh Dommaraju från Indien. Matchen över högst 14 partier började den 24 november och avgjordes av remin i parti 13 den 10 december.',
      'Alla partier finns kvar här, med drag, klockor och datoranalys. Spela upp dem, spela vidare från valfri ställning mot en bot som öppnar som någon av spelarna, eller spela öppningen själv. Själva sajten är på engelska.',
    ],
    games: { heading: 'De 13 partierna', columns: ['Parti', 'Vit', 'Svart', 'Resultat', 'Öppning'] },
    howHeading: 'Det här kan du göra',
    how: [
      ['Gå igenom ett parti', ': dragen med klockor, en stapel och en graf som visar vem som stod bättre, och märken vid misstagen.'],
      ['Spela öppningen', ': börja där partiet lämnade botens öppningsbok. Boten öppnar som Gukesh eller Sindarov och spelar sedan som en stark människa.'],
      ['Träna öppningen', ': lägg den i ditt eget bibliotek och repetera den tills den sitter.'],
    ],
    faqHeading: 'Frågor och svar',
    faq: [
      [
        'Vem vann schack-VM 2026?',
        'Javokhir Sindarov, med tre vinster, en förlust och nio remier mot Gukesh Dommaraju, som hade varit världsmästare sedan 2024.',
      ],
      [
        'Varför spelades bara 13 av de 14 partierna?',
        'Den som först fick 7½ poäng vann titeln. Remin i parti 13 gav Sindarov den sista halva poängen, så parti 14, som var planerat till den 11 december, behövdes inte.',
      ],
      [
        'Behöver jag ett konto?',
        'Nej. Om du tippade eller chattade under matchen kan du logga in med Lichess för att hämta eller radera det som Shadowbook har sparat om dig.',
      ],
      ['Kostar det något?', 'Nej, och det finns ingen reklam. Besöken räknas anonymt, utan kakor. Koden är öppen källkod.'],
      ['Är det här FIDE:s officiella sida?', 'Nej. Shadowbook är ett fristående fanprojekt utan koppling till FIDE.'],
    ],
    homeLink: 'Spela mot vem som helst',
    sourceLink: 'Källkod på GitHub',
  },
];

/** The Uzbek and Hindi pages, whose texts nobody could keep up to date. Their addresses lead to the English page. */
export const RETIRED = [{ path: '/uz/shaxmat-jahon-chempionati-2026/' }, { path: '/hi/vishwa-shatranj-championship-2026/' }];

const X_DEFAULT = PAGES[0];
const url = (page) => `${SITE}${page.path}`;
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const attr = (s) => esc(s).replace(/"/g, '&quot;');

function structuredData(page) {
  const players = ['Gukesh Dommaraju', 'Javokhir Sindarov'].map((name) => ({ '@type': 'Person', name }));
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'SportsEvent',
      name: page.eventName,
      sport: 'Chess',
      inLanguage: page.lang,
      startDate: '2026-11-24',
      endDate: '2026-12-10',
      eventStatus: 'https://schema.org/EventScheduled',
      eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
      location: {
        '@type': 'Place',
        name: 'Fondation Martin Bodmer',
        address: { '@type': 'PostalAddress', addressLocality: 'Cologny, Geneva', addressCountry: 'CH' },
      },
      organizer: { '@type': 'Organization', name: 'FIDE', url: 'https://www.fide.com/' },
      competitor: players,
      // Google's event report reads `performer`; schema.org's SportsEvent uses `competitor`. Same two people.
      performer: players,
      image: `${SITE}/og-match.png`,
      url: url(page),
      description: page.description,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      inLanguage: page.lang,
      mainEntity: page.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
    },
  ];
}

/** The games as a table, for crawlers and readers without JavaScript: the app lists them itself. Lichess names the openings in English. */
function gamesTable({ heading, columns }) {
  const rows = GAMES.map((g) => {
    const cells = [`<a href="#game/${g.id}">${g.id}</a>`, NAMES[g.white], NAMES[g.black], RESULTS[g.result]].map((cell) => `<td>${cell}</td>`);
    return `          <tr>${cells.join('')}<td lang="en">${esc(g.opening)}</td></tr>`;
  });
  return `
      <div class="seo-games">
      <h2>${esc(heading)}</h2>
      <table>
        <thead>
          <tr>${columns.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr>
        </thead>
        <tbody>
${rows.join('\n')}
        </tbody>
      </table>
      </div>`;
}

/** The full HTML document for one language. */
export function renderPage(page) {
  const others = PAGES.filter((p) => p !== page);
  const hreflang = [...PAGES.map((p) => [p.lang, p]), ['x-default', X_DEFAULT]]
    .map(([code, p]) => `    <link rel="alternate" hreflang="${code}" href="${url(p)}" />`)
    .join('\n');
  const localeAlternates = others.map((p) => `    <meta property="og:locale:alternate" content="${p.ogLocale}" />`).join('\n');
  const how = page.how.map(([strong, rest]) => `        <li><strong>${esc(strong)}</strong>${rest}</li>`).join('\n');
  const faq = page.faq.map(([q, a]) => `      <h3>${esc(q)}</h3>\n      <p>${esc(a)}</p>`).join('\n');
  const langLinks = others.map((p) => `<a href="${p.path}" hreflang="${p.lang}" lang="${p.lang}">${esc(p.label)}</a>`).join(' · ');
  // The app itself is in English, so on the other pages its container says so.
  const root = page.lang === 'en' ? '<div id="root"></div>' : '<div id="root" lang="en"></div>';

  return `<!doctype html>
<html lang="${page.lang}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${esc(page.title)}</title>
    <meta name="description" content="${attr(page.description)}" />
    <link rel="canonical" href="${url(page)}" />
${hreflang}
    <meta name="theme-color" content="#121418" />
    <link rel="manifest" href="/manifest.webmanifest" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <meta name="apple-mobile-web-app-title" content="Shadowbook" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Shadowbook" />
    <meta property="og:locale" content="${page.ogLocale}" />
${localeAlternates}
    <meta property="og:url" content="${url(page)}" />
    <meta property="og:title" content="${attr(page.ogTitle)}" />
    <meta property="og:description" content="${attr(page.description)}" />
    <meta property="og:image" content="${SITE}/og-match.png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${attr(page.ogImageAlt)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <script type="application/ld+json">
${JSON.stringify(structuredData(page), null, 2).replace(/</g, '\\u003c')}
    </script>
    <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Ccircle cx='12' cy='16' r='9' fill='none' stroke='%23F2B544' stroke-width='2.5'/%3E%3Ccircle cx='20' cy='16' r='9' fill='none' stroke='%236CB4F5' stroke-width='2.5'/%3E%3C/svg%3E" />
    <link rel="preload" href="/node_modules/@fontsource/inter/files/inter-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin />
    <link rel="preload" href="/node_modules/@fontsource/big-shoulders-display/files/big-shoulders-display-latin-800-normal.woff2" as="font" type="font/woff2" crossorigin />
    <noscript><style>html body[data-view='match'] > #root { min-height: 0; }</style></noscript>
  </head>
  <body data-view="match">
    ${root}
    <section class="seo-content" aria-labelledby="seo-h">
      <h1 id="seo-h">${esc(page.heading)}</h1>
${page.intro.map((p) => `      <p>${esc(p)}</p>`).join('\n')}${gamesTable(page.games)}
      <h2>${esc(page.howHeading)}</h2>
      <ul>
${how}
      </ul>
      <h2>${esc(page.faqHeading)}</h2>
${faq}
      <p>${langLinks}</p>
      <p><a href="/">${esc(page.homeLink)}</a> · <a href="${REPO}">${esc(page.sourceLink)}</a></p>
    </section>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`;
}

/** The page at a retired address: it sends you on to the English match page, and does not start the app. */
export function renderRedirect() {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>This page has moved | Shadowbook</title>
    <meta name="robots" content="noindex" />
    <link rel="canonical" href="${url(X_DEFAULT)}" />
    <meta http-equiv="refresh" content="0; url=${X_DEFAULT.path}" />
    <meta name="theme-color" content="#121418" />
    <style>
      body { margin: 0; padding: 24px; background: #121418; color: #e9eaee; font: 16px/1.5 system-ui, sans-serif; }
      a { color: #f2b544; }
    </style>
  </head>
  <body>
    <h1>This page has moved</h1>
    <p><a href="${X_DEFAULT.path}">${esc(X_DEFAULT.title)}</a></p>
  </body>
</html>
`;
}

/** public/sitemap.xml: every match page with links to its translations, then the start page. */
export function renderSitemap() {
  const alternates = [...PAGES.map((p) => [p.lang, p]), ['x-default', X_DEFAULT]]
    .map(([code, p]) => `    <xhtml:link rel="alternate" hreflang="${code}" href="${url(p)}" />`)
    .join('\n');
  const entries = PAGES.map(
    (page) => `  <url>
    <loc>${url(page)}</loc>
    <lastmod>${LASTMOD}</lastmod>
${alternates}
  </url>`,
  ).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries}
  <url>
    <loc>${SITE}/</loc>
    <lastmod>${LASTMOD}</lastmod>
  </url>
</urlset>
`;
}

/** Where a page's index.html lives, relative to the repository root. */
export const fileFor = (page) => `${page.path.slice(1)}index.html`;

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  for (const page of [...PAGES, ...RETIRED]) {
    const file = resolve(root, fileFor(page));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, RETIRED.includes(page) ? renderRedirect() : renderPage(page));
    console.log(`wrote ${fileFor(page)}`);
  }
  writeFileSync(resolve(root, 'public/sitemap.xml'), renderSitemap());
  console.log('wrote public/sitemap.xml');
}
