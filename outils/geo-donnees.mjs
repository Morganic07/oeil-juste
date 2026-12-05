// Extrait de GeoGayssr les données des épreuves de géographie : la carte des 197 pays de l'ONU
// (déjà projetée et simplifiée) et les noms alternatifs acceptés à la saisie.
// Usage : node outils/geo-donnees.mjs <dossier data de geogayssr>
// Produit geo-data.js, chargé à la demande par geo.js (un script, pas un fetch : le jeu marche aussi en file://).
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = process.argv[2];
if (!source) {
  console.error('Usage : node outils/geo-donnees.mjs <dossier data de geogayssr>');
  process.exit(1);
}

const carte = JSON.parse(readFileSync(join(source, 'carte-onu.json'), 'utf8'));
const alias = JSON.parse(readFileSync(join(source, 'alias.json'), 'utf8'));
if (carte.perimetre !== 'onu') throw new Error(`carte inattendue : ${carte.perimetre}`);

const entites = carte.entites.map((e) => {
  const out = { id: e.id, fr: e.fr, en: e.en, c: e.continent, d: e.d, zone: e.zone };
  if (e.forme) out.forme = e.forme;
  if (e.pastille) out.pastille = true;
  return out;
});
const ids = new Set(entites.map((e) => e.id));
const aliasOnu = Object.fromEntries(Object.entries(alias).filter(([id]) => ids.has(id)));

const donnees = { w: carte.largeur, h: carte.hauteur, entites, alias: aliasOnu };
const sortie = join(dirname(fileURLToPath(import.meta.url)), '..', 'geo-data.js');
writeFileSync(sortie, `/* Généré par outils/geo-donnees.mjs depuis GeoGayssr : ne pas modifier à la main. */\nwindow.JAO_GEO = ${JSON.stringify(donnees)};\n`);
console.log(`${entites.length} pays, ${entites.filter((e) => e.forme).length} formes, ${Object.keys(aliasOnu).length} entrées d'alias → ${sortie}`);
