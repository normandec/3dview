# Sfera — večpogledna 3D rekonstrukcija

Sfera v brskalniku iz prekrivajočih se fotografij in izbranih video-kadrov izračuna **redko geometrijsko rekonstrukcijo** prostora. OpenCV ORB poišče značilne točke, ujemanja povežejo poglede, RANSAC oceni esencialno matriko in relativno pozo kamer, triangulacija izračuna 3D-točke, lokalna Delaunayjeva triangulacija pa izdela grobo barvno površinsko mrežo. Prikaz vsebuje tudi ocenjene položaje kamer.

Datoteke se dekodirajo in obdelujejo lokalno v brskalniku; aplikacija jih ne nalaga na strežnik. Prikaz se privzeto odpre kot oblak točk; približno mrežo lahko vklopiš v orodni vrstici. Gumb **Izvozi PLY** shrani oblak točk in izračunane ploskve.

## Uporaba

- Izberi ali spusti **vsaj tri** fotografije in/ali video istega prostora. Za uporabnejšo mrežo priporočamo 10 ali več prekrivajočih se pogledov. Obdelava uporabi največ 18 pogledov; video-posnetkom se izberejo vzorčeni kadri.
- Med fotografiranjem hodi oziroma se premikaj okoli **mirujočega** prizora. Zaporedni pogledi naj si delijo veliko vidne vsebine. Samo obračanje kamere z iste točke ne zagotovi potrebne globinske paralakse.
- Posnemi dovolj podrobne, enakomerno osvetljene površine. Izogibaj se zameglitvi, ponavljajočim se vzorcem, odsevom, steklu in premikajočim se predmetom.
- Povleci po pogledu za obračanje, uporabi `W A S D` za premik, `Q / E` za višino ter kolesce za globino. Klik na oznako kamere pokaže pripadajoči pogled.

## Omejitve

To je **redka fotogrametrična ocena**, ne gosta, zaprta ali proizvodno natančna rekonstrukcija. Potrebnih je več pogledov istega statičnega prizora; iz ene fotografije dejanske globine ni mogoče izračunati. Trenutna različica uporablja približno goriščno razdaljo za normalizirano sliko 800 × 600, ne bere kalibracije objektiva in ne izvaja bundle adjustmenta. Merilo je zato relativno in poljubno — ni v metrih. Redka ujemanja pomenijo redko mrežo, posamezne ploskve pa so lahko približek; gladke, enobarvne, odsevne ali ponavljajoče se površine ter velika rotacija brez premika kamere pogosto ne uspejo.

## Razvoj

```bash
npm install
npm run dev
```

Preverjanje in produkcijska izgradnja:

```bash
npm test
npm run build
npm run preview
```

## Objavljanje

GitHub Actions workflow v `.github/workflows/deploy.yml` zgradi stran in jo objavi na GitHub Pages ob spremembah v `main`. Vir GitHub Pages je nastavljen na **GitHub Actions**.
