# Sfera — povezani 3D svet

Sfera je spletni prototip, ki iz naloženih fotografij in videov samodejno sestavi eno neprekinjeno, zavito 3D okolje. Mediji zaporedno oblečejo skupno tunelsko površino; svetlost slike ali prvega video-kadra ustvari plitek relief, videi pa se nato predvajajo kot žive teksture. Razširjeni odseki, povezovalni loki in svetlobne vodilne črte sestavijo prehoden prostor — ne zbirke lebdečih kartic.

Datoteke se obdelujejo lokalno v brskalniku in se ne nalagajo na strežnik. Relief je proceduralna ocena iz svetlosti, ne fotogrametrična ali nevronska rekonstrukcija prave globine prizora.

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

- Povleci fotografije in videe na stran ali uporabi **Dodaj medije**.
- Sfera jih v vrstnem redu uvoza samodejno združi v en povezan, zavit 3D svet.
- Povleci miško po pogledu za obračanje; klik na steno pokaže pripadajoči medij.
- `W A S D` premika, `Q / E` dviguje in spušča, kolesce pa te pomika naprej ali nazaj.
- Gumb za ponastavitev te vrne na začetek. Demonstracijski svet se zamenja ob prvem uvozu.

## Objavljanje

GitHub Actions workflow v `.github/workflows/deploy.yml` zgradi stran in jo objavi na GitHub Pages ob potisku na `main`. Vir GitHub Pages je nastavljen na **GitHub Actions**.
