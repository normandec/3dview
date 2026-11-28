# Sfera — Spatial Studio

Sfera je majhen, samostojen spletni prototip za raziskovanje fotografij in videov v interaktivnem 3D prostoru. Datoteke se obdelujejo lokalno v brskalniku in se ne nalagajo na strežnik.

## Zaženi lokalno

```bash
npm install
npm run dev
```

Za produkcijski izvoz:

```bash
npm run build
npm run preview
```

## Uporaba

- Povleci slike ali videe na stran ali uporabi **Dodaj medije**.
- Datoteke se razporedijo po prostorski spirali; fotografije in videi ostanejo pomešani.
- Povleci miško po praznem prostoru za obračanje pogleda, klikni medij za podrobnosti.
- `W A S D` premika, `Q / E` dviguje in spušča, kolesce pa premika globlje v prostor.
- Gumb za ponastavitev vrne pogled na začetek. Demonstracijski prostor se zamenja ob prvem uvozu.

Sfera ustvari prostorsko, navigabilno predstavitev iz 2D medijev (ne izvaja fotogrametrije ali generiranja volumetričnih 3D modelov).

## Objavljanje

GitHub Actions workflow v `.github/workflows/deploy.yml` zgradi stran in jo objavi na GitHub Pages ob potisku na `main` ali na aktivno vejo. V nastavitvah repozitorija mora biti **Pages → Build and deployment → Source** nastavljen na **GitHub Actions**.
