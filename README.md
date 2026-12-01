# Bura Luka

Originalna mobilna 3D akcijska igra otvorenog svijeta smještena u izmišljeni jadranski primorski grad **Kaštel Bura**, izrađena bez vanjskih poslužitelja i u potpunosti igriva bez internetske veze (offline PWA).

## Jednokratno postavljanje GitHub Pagesa

1. Otvorite repozitorij na GitHubu i idite na **Settings → Pages**.
2. Pod **Build and deployment → Source** odaberite **GitHub Actions**.
3. Svaki push na granu `main` automatski pokreće testove (`node --test`), provjeru resursa (`node scripts/validate.mjs`), označava verziju predmemorije servisa `sw.js` i objavljuje igru na vašu GitHub Pages adresu.

## Instalacija na mobitel (PWA)

Igra radi isključivo u **vodoravnom (landscape)** položaju i nakon prvog učitavanja radi potpuno bez interneta.

### Android (Chrome / Edge)
1. Otvorite objavljenu GitHub Pages poveznicu u Chromeu.
2. Dodirnite gumb **Instaliraj aplikaciju** u glavnom izborniku ili otvorite izbornik preglednika (**⋮**) i odaberite **Dodaj na početni zaslon / Instaliraj aplikaciju**.
3. Pokrenite ikonu **Bura Luka** s početnog zaslona za prikaz preko cijelog zaslona.

### iPhone / iPad (Safari)
1. Otvorite objavljenu GitHub Pages poveznicu u Safariju.
2. Dodirnite gumb **Dijeli** (kvadrat sa strelicom prema gore).
3. Pomaknite popis i odaberite **Dodaj na početni zaslon** (*Add to Home Screen*).
4. Pokrenite igru s početnog zaslona i okrenite uređaj vodoravno.

## Napomena o autorskim pravima

Neslužbeni projekt obožavatelja. Nije povezan s Rockstar Games ni Take-Two niti ih isti podržavaju. Sva imena mjesta, likova, vozila, oružja i trgovina u potpunosti su izmišljena.
