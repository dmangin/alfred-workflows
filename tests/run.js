#!/usr/bin/env osascript -l JavaScript
// Tests unitaires de lib/ : osascript -l JavaScript tests/run.js (ou make test).
// Aucun accès au navigateur ni à NotePlan : fonctions pures uniquement.
'use strict';

ObjC.import('Foundation');
ObjC.import('stdlib');
const require = (() => {
  const argv = ObjC.deepUnwrap($.NSProcessInfo.processInfo.arguments);
  let me = argv.find((a) => /\.js$/.test(a));
  if (!me.startsWith('/')) me = ObjC.unwrap($.NSFileManager.defaultManager.currentDirectoryPath) + '/' + me;
  const root = ObjC.unwrap($(me).stringByResolvingSymlinksInPath).replace(/\/(workflows\/[^/]+|tests|tools)\/[^/]+$/, '');
  const src = $.NSString.stringWithContentsOfFileEncodingError(root + '/lib/require.js', $.NSUTF8StringEncoding, null);
  return new Function('root', ObjC.unwrap(src))(root);
})();

const dates = require('lib/dates');
const noteplan = require('lib/noteplan');
const { TODAY, parseFollowArgs, resolveDate, isWaiting, planTask, followTaskLine, findOpenTask, dueBadge, markTask, sortFollow, closeFollow, completeFollow,
  archiveTitle, archiveFollow, mergeArchive } = require('lib/follow');
const gmail = require('lib/sources/gmail');
const wavebox = require('lib/wavebox');
const { buildMarkdown, messageKey } = require('lib/sources/slack');

let passed = 0;
const failures = [];
function eq(name, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) passed++;
  else failures.push(name + '\n    obtenu  : ' + a + '\n    attendu : ' + e);
}

// --- dates : jours ouvrés, week-end calé sur le lundi ---------------------
const D = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min);
const wd = (from, n) => dates.frDate(dates.addWorkingDays(from, n));
[
  ['lundi + 0', D(2026, 9, 28), 0, '28/09/2026'],
  ['lundi + 1', D(2026, 9, 28), 1, '29/09/2026'],
  ['lundi + 4', D(2026, 9, 28), 4, '02/10/2026'],
  ['lundi + 5', D(2026, 9, 28), 5, '05/10/2026'],
  ['vendredi + 1', D(2026, 10, 2), 1, '05/10/2026'],
  ['vendredi + 3', D(2026, 10, 2), 3, '07/10/2026'],
  ['samedi + 0 -> lundi', D(2026, 10, 3), 0, '05/10/2026'],
  ['samedi + 1 -> mardi', D(2026, 10, 3), 1, '06/10/2026'],
  ['dimanche + 0 -> lundi', D(2026, 10, 4), 0, '05/10/2026'],
  ['dimanche + 1 -> mardi', D(2026, 10, 4), 1, '06/10/2026'],
  ['fin de mois : mercredi 30/09 + 2', D(2026, 9, 30), 2, '02/10/2026'],
  ['mercredi + 10', D(2026, 9, 30), 10, '14/10/2026'],
  ['N en texte', D(2026, 9, 28), '3', '01/10/2026'],
  ['N invalide -> 0', D(2026, 9, 28), 'abc', '28/09/2026'],
].forEach(([name, from, n, exp]) => eq('addWorkingDays ' + name, wd(from, n), exp));

eq('npDate à 00:30 locale (pas de décalage UTC)', dates.npDate(D(2026, 9, 29, 0, 30)), '20260929');
eq('isoDate', dates.isoDate(D(2026, 1, 5)), '2026-01-05');

// --- parseur fe -------------------------------------------------------------
eq('args vides', parseFollowArgs(''), { days: null, date: null, today: false, prio: '', action: '' });
eq('args « 0 »', parseFollowArgs('0'), { days: 0, date: null, today: false, prio: '', action: '' });
eq('args « 2 »', parseFollowArgs('2'), { days: 2, date: null, today: false, prio: '', action: '' });
eq('args « 2 !!! »', parseFollowArgs('2 !!!'), { days: 2, date: null, today: false, prio: '!!!', action: '' });
eq('args « 2 !!! voir XX »', parseFollowArgs('2 !!! voir XX'), { days: 2, date: null, today: false, prio: '!!!', action: 'voir XX' });
eq('args « !! relancer »', parseFollowArgs('!! relancer'), { days: null, date: null, today: false, prio: '!!', action: 'relancer' });

eq('args « 25/12 !! voir »', parseFollowArgs('25/12 !! voir'), { days: null, date: { day: 25, month: 12, year: null }, today: false, prio: '!!', action: 'voir' });
eq('args « 4/1/27 »', parseFollowArgs('4/1/27'), { days: null, date: { day: 4, month: 1, year: 27 }, today: false, prio: '', action: '' });
eq('args « 04/01/2027 suivre »', parseFollowArgs('04/01/2027 suivre').date, { day: 4, month: 1, year: 2027 });
eq('args « 4/1!!! » collés', parseFollowArgs('4/1!!!').prio, '!!!');
eq('args « 3/4voir » : pas une date', parseFollowArgs('3/4voir'), { days: 3, date: null, today: false, prio: '', action: '/4voir' });
eq('args « 4/1/202 » : pas une date', parseFollowArgs('4/1/202').date, null);
eq('args « today !! relancer »', parseFollowArgs('today !! relancer'), { days: null, date: null, today: true, prio: '!!', action: 'relancer' });
eq('args « Today » casse ignorée', parseFollowArgs('Today').today, true);
eq('args « today!!! » collés', parseFollowArgs('today!!!').prio, '!!!');
eq('args « todays » : une action', parseFollowArgs('todays news'), { days: null, date: null, today: false, prio: '', action: 'todays news' });
// --- date saisie : année déduite --------------------------------------------
const rd = (args, today) => { const d = resolveDate(parseFollowArgs(args).date, today); return d && dates.frDate(d); };
const dec16 = D(2026, 12, 16, 18, 0);
eq('date : plus tard cette année', rd('25/12', dec16), '25/12/2026');
eq('date : aujourd\'hui compris', rd('16/12', dec16), '16/12/2026');
eq('date : passée -> année suivante', rd('15/12', dec16), '15/12/2027');
eq('date : janvier -> année suivante', rd('4/1', dec16), '04/01/2027');
eq('date : année sur deux chiffres', rd('4/1/27', dec16), '04/01/2027');
eq('date : année donnée, même passée', rd('1/3/2025', dec16), '01/03/2025');
eq('date : 29/2 -> prochaine année bissextile', rd('29/2', dec16), '29/02/2028');
eq('date : impossible', rd('31/2', dec16), null);
eq('date : 29/2 d\'une année non bissextile', rd('29/2/2027', dec16), null);
eq('date : mois 13', rd('1/13', dec16), null);
eq('date : jour 0', rd('0/5', dec16), null);
eq('date : week-end gardé', rd('26/12', dec16), '26/12/2026');
eq('date : à minuit', resolveDate({ day: 25, month: 12, year: null }, dec16).getHours(), 0);

// --- aiguillage attente / action ---------------------------------------------
[
  ['action vide', '', true],
  ['verbe seul', 'Suivre', true],
  ['verbe, casse ignorée', 'suivre devis Bob', true],
  ['verbe en mot entier seulement', 'suivi devis', false],
  ['verbe collé', 'Suivrez', false],
  ['autre action', 'relancer Bob', false],
  ['verbe pas en tête', 'relancer et suivre', false],
].forEach(([name, action, exp]) => eq('isWaiting ' + name, isWaiting(action, 'Suivre'), exp));
eq('isWaiting verbe configuré accentué', isWaiting('ÉCOUTER la réponse', 'écouter'), true);
eq('isWaiting verbe avec caractères spéciaux', isWaiting('(att) x', '(att)'), true);

const P = (args) => planTask(args, { verb: 'Suivre', waitingDays: 2 });
[
  ['fe -> attente, délai par défaut', '', { waiting: true, days: 2, date: null, prio: '', action: 'Suivre' }],
  ['fe 0 -> attente J+0', '0', { waiting: true, days: 0, date: null, prio: '', action: 'Suivre' }],
  ['fe !!! -> attente, délai par défaut', '!!!', { waiting: true, days: 2, date: null, prio: '!!!', action: 'Suivre' }],
  ['fe 3 suivre devis -> attente J+3', '3 suivre devis', { waiting: true, days: 3, date: null, prio: '', action: 'suivre devis' }],
  ['fe relancer -> action J+0', 'relancer Bob', { waiting: false, days: 0, date: null, prio: '', action: 'relancer Bob' }],
  ['fe 25/12 suivre -> attente, date gardée', '25/12 suivre', { waiting: true, days: 2, date: { day: 25, month: 12, year: null }, prio: '', action: 'suivre' }],
  ['fe 2 !!! répondre -> action J+2', '2 !!! répondre', { waiting: false, days: 2, date: null, prio: '!!!', action: 'répondre' }],
].forEach(([name, args, exp]) => eq('planTask ' + name, P(args), exp));

// --- ligne de tâche et URL NotePlan -----------------------------------------
const line = followTaskLine({
  prio: '!!!', action: 'Suivre', created: D(2026, 9, 28), author: '@xy',
  link: '[@: Budget  2027](https://mail.google.com/mail/u/0/#inbox/abc)',
});
eq('ligne complète', line, '- [ ] !!! 28/09/2026: Suivre @xy [@: Budget 2027](https://mail.google.com/mail/u/0/#inbox/abc)');
eq('ligne sans priorité ni auteur',
  followTaskLine({ prio: '', action: 'Suivre', created: D(2026, 9, 28), author: '', link: '[x](u)' }),
  '- [ ] 28/09/2026: Suivre [x](u)');

eq('URL note du jour', noteplan.addTextUrl({ date: D(2026, 10, 1), text: '- [ ] a b' }),
  'noteplan://x-callback-url/addText?noteDate=20261001&openNote=yes&text=-%20%5B%20%5D%20a%20b');
eq('URL création de note', noteplan.addNoteUrl({ title: 'En attente', text: '- [ ] a' }),
  'noteplan://x-callback-url/addNote?noteTitle=En%20attente&openNote=yes&text=-%20%5B%20%5D%20a');
eq('URL ouverture de note', noteplan.openNoteUrl('En attente'), 'noteplan://x-callback-url/openNote?noteTitle=En%20attente');
eq('URL recherche', noteplan.searchUrl('FMfcgzAAAA'), 'noteplan://x-callback-url/search?text=FMfcgzAAAA');

// --- doublons dans la note de suivi ------------------------------------------
const note = `# En attente de retour
- [x] 01/10/2026: Suivre [@: fini](https://mail.google.com/mail/u/0/#inbox/KEYDONE0000000000) >2026-10-03
- [ ] 02/10/2026: Suivre @bob [@: devis](https://mail.google.com/mail/u/0/#inbox/KEYOPEN0000000000) >2026-10-06
* [ ] Suivre sans date KEYSTAR0000000000`;
eq('doublon : tâche ouverte', findOpenTask(note, 'KEYOPEN0000000000'), { created: '02/10/2026', index: 2 });
eq('doublon : tâche faite ignorée', findOpenTask(note, 'KEYDONE0000000000'), null);

// --- note de suivi : tableau, sections rangées par tranches d'échéance ---------
const sortDay = D(2026, 11, 9, 23, 30); // lundi soir : seule la date compte
const tidy = (s, o = {}) => sortFollow(s, Object.assign({ today: sortDay }, o));
// Sans le récapitulatif, pour les tests qui ne portent pas dessus.
const LEGEND = '🔴 retard > 7 j · 🟠 retard ≤ 7 j · 🟣 aujourd\'hui · 🟡 7 prochains jours · 🔵 plus tard · ⚪ sans échéance';
const RULE = '| ------------- | ----------- | ----------- | ----------- | ----------- | ----------- | ----------- |';
const isSummary = (l) => /^\| (À faire|En attente) \(\d+\) \|/.test(l);
const body = (s) => {
  const lines = s.split('\n');
  const a = lines.findIndex(isSummary), b = lines.indexOf(LEGEND);
  if (a >= 0 && b >= a) lines.splice(a, b - a + (lines[b + 1] === '' ? 2 : 1));
  return lines.join('\n');
};
const npUrl = (h) => 'noteplan://x-callback-url/openNote?noteTitle=' + encodeURIComponent('Suivi#' + h);
const followNote = [
  '---', 'icon: x', '---', '# Suivi', 'liens', '',
  '## À faire',
  '- [ ] 08/11/2026: x >2026-11-09',
  '- [ ] ! 01/11/2026: y >2026-11-01',
  '',
  '## En attente',
  'intro libre',
  '- [ ] 01/10/2026: Suivre a >2026-11-03',
  '\t> 05/10/2026: relancé',
  '',
  '- [ ] !!! 02/10/2026: Suivre b >2026-11-05',
  '- [x] 03/10/2026: 🔴 Suivre c >2026-10-20',
  '\t> fait',
  '- [ ] 04/10/2026: Suivre d >2026-12-05',
  '- [ ] sans échéance',
  '- [-] 05/10/2026: Suivre e >2026-09-01',
  '',
  '## Terminé',
  '- [x] 01/09/2026: vieux >2026-12-31',
  '',
].join('\n');
eq('rangement : tableau, tranches urgentes d\'abord, priorité, finies déplacées', tidy(followNote).split('\n'), [
  '---', 'icon: x', '---', '# Suivi', 'liens', '',
  '| À faire (2) | 🔴 [ 1 ](' + npUrl('🔴 À faire · retard > 7 j') + ') | 🟠 — | ' +
    '🟣 [ 1 ](noteplan://x-callback-url/openNote?noteTitle=Suivi%23%F0%9F%9F%A3%20%C3%80%20faire%20%C2%B7%20aujourd\'hui) | 🟡 — | 🔵 — | ⚪ — |',
  RULE,
  '| En attente (4) | 🔴 — | 🟠 [ 2 ](' + npUrl('🟠 En attente · retard ≤ 7 j') + ') | 🟣 — | 🟡 — | ' +
    '🔵 [ 1 ](' + npUrl('🔵 En attente · plus tard') + ') | ⚪ [ 1 ](' + npUrl('⚪ En attente · sans échéance') + ') |',
  LEGEND,
  '',
  '## À faire',
  '### 🔴 À faire · retard > 7 j',
  '- [ ] ! 01/11/2026: 🔴 y >2026-11-01',
  '', '### 🟣 À faire · aujourd\'hui',
  '- [ ] 08/11/2026: 🟣 x >2026-11-09',
  '',
  '## En attente',
  'intro libre',
  '', '### 🟠 En attente · retard ≤ 7 j',
  '- [ ] !!! 02/10/2026: 🟠 Suivre b >2026-11-05',
  '- [ ] 01/10/2026: 🟠 Suivre a >2026-11-03',
  '\t> 05/10/2026: relancé',
  '', '### 🔵 En attente · plus tard',
  '- [ ] 04/10/2026: 🔵 Suivre d >2026-12-05',
  '', '### ⚪ En attente · sans échéance',
  '- [ ] ⚪ sans échéance',
  '',
  '## Terminé',
  '- [x] 03/10/2026: Suivre c >2026-10-20',
  '\t> fait',
  '- [x] 01/09/2026: vieux >2026-12-31',
  '',
  '## Annulé',
  '- [-] 05/10/2026: Suivre e >2026-09-01',
  '',
]);
eq('rangement : idempotent', tidy(tidy(followNote)), tidy(followNote));
eq('rangement : le lendemain, tranches et tableau refaits', tidy(tidy(followNote), { today: D(2026, 11, 10) }), tidy(followNote, { today: D(2026, 11, 10) }));
eq('rangement : anciens récapitulatifs (lignes, tableau) retirés, ce qui les entoure gardé',
  tidy('# S\navant\n| Échéance | vieux |\n|---|\napres\n**À faire** (3) : vieux\n' + LEGEND + '\n\n## À faire\n## En attente').split('\n'),
  ['# S', 'avant', 'apres', '', '| À faire (0) | 🔴 — | 🟠 — | 🟣 — | 🟡 — | 🔵 — | ⚪ — |', RULE,
    '| En attente (0) | 🔴 — | 🟠 — | 🟣 — | 🟡 — | 🔵 — | ⚪ — |', LEGEND, '', '## À faire', '## En attente']);
eq('rangement : largeurs du tableau (ligne de séparation) gardées, centrage compris',
  tidy('# S\n| À faire (9) | x |\n| --- | :---: | - | - | - | - | -------- |\n| En attente (9) | y |\n' + LEGEND + '\n## À faire\n## En attente').split('\n')[3],
  '| --- | :---: | - | - | - | - | -------- |');
eq('rangement : ligne de séparation d\'une autre forme remplacée',
  tidy('# S\n| À faire (9) | x |\n| --- | --- |\n## À faire\n## En attente').split('\n')[3], RULE);
eq('rangement : récapitulatif séparé du titre par une ligne vide, gardée',
  tidy(tidy('# S\n\n## À faire\n## En attente')).split('\n').slice(0, 3).map((l) => l.slice(0, 15)), ['# S', '', '| À faire (0) |']);
eq('rangement : tranche par jour, priorité puis échéance puis création',
  body(tidy('# S\n## À faire\n- [ ] 02/11/2026: a >2026-11-10\n- [ ] 01/11/2026: b >2026-11-10\n- [ ] !! 03/11/2026: c >2026-11-16\n' +
    '- [ ] 04/11/2026: d >2026-11-09\n- [ ] 04/11/2026: e >2026-11-17\n## En attente')),
  '# S\n\n## À faire\n### 🟣 À faire · aujourd\'hui\n- [ ] 04/11/2026: 🟣 d >2026-11-09\n\n### 🟡 À faire · 7 prochains jours\n' +
    '- [ ] !! 03/11/2026: 🟡 c >2026-11-16\n- [ ] 01/11/2026: 🟡 b >2026-11-10\n- [ ] 02/11/2026: 🟡 a >2026-11-10\n' +
    '\n### 🔵 À faire · plus tard\n- [ ] 04/11/2026: 🔵 e >2026-11-17\n## En attente');
eq('rangement : échéance = dernier >date de la ligne',
  body(tidy('# S\n## À faire\n## En attente\n- [ ] a >2026-11-20 puis >2026-11-01\n- [ ] b >2026-11-05')),
  '# S\n\n## À faire\n## En attente\n### 🔴 En attente · retard > 7 j\n- [ ] 🔴 a >2026-11-20 puis >2026-11-01\n' +
    '\n### 🟠 En attente · retard ≤ 7 j\n- [ ] 🟠 b >2026-11-05');
eq('rangement : tâche ajoutée à sa place dans sa section',
  body(tidy('# S\n## À faire\n- [ ] 01/10/2026: x >2026-11-20\n- [ ] 01/10/2026: y >2026-11-01\n## En attente\n- [ ] w >2026-11-20',
    { add: { section: 'À faire', line: '- [ ] 09/11/2026: z >2026-11-01' } })),
  '# S\n\n## À faire\n### 🔴 À faire · retard > 7 j\n- [ ] 01/10/2026: 🔴 y >2026-11-01\n- [ ] 09/11/2026: 🔴 z >2026-11-01\n' +
    '\n### 🔵 À faire · plus tard\n- [ ] 01/10/2026: 🔵 x >2026-11-20\n## En attente\n### 🔵 En attente · plus tard\n- [ ] 🔵 w >2026-11-20');
eq('rangement : ancienne note sans sections, son bloc va sous En attente',
  body(tidy('---\nicon: x\n---\n# W\nintro\n- [ ] a >2026-11-01\n- [ ] b >2026-12-01\n\n## Terminé\n- [x] z')).split('\n'),
  ['---', 'icon: x', '---', '# W', '', '## À faire', '', '## En attente', 'intro', '', '### 🔴 En attente · retard > 7 j', '- [ ] 🔴 a >2026-11-01',
    '', '### 🔵 En attente · plus tard', '- [ ] 🔵 b >2026-12-01', '', '## Terminé', '- [x] z']);
eq('rangement : note vide, sections et récapitulatif sans liens créés, tâche ajoutée',
  tidy('', { add: { section: 'En attente', line: '- [ ] t >2026-11-15' } }).split('\n'), [
    '| À faire (0) | 🔴 — | 🟠 — | 🟣 — | 🟡 — | 🔵 — | ⚪ — |', RULE, '| En attente (1) | 🔴 — | 🟠 — | 🟣 — | 🟡 1 | 🔵 — | ⚪ — |', LEGEND,
    '', '## À faire', '', '## En attente', '### 🟡 En attente · 7 prochains jours', '- [ ] 🟡 t >2026-11-15', '']);
eq('rangement : À faire seule, En attente ajoutée après',
  body(tidy('# S\n## À faire\n- [ ] x >2026-11-20\n## Terminé')), '# S\n\n## À faire\n### 🔵 À faire · plus tard\n- [ ] 🔵 x >2026-11-20\n\n## En attente\n## Terminé');
eq('rangement : section et sous-section ajoutées par l\'utilisateur intactes',
  body(tidy('# S\n## À faire\n## En attente\n- [ ] a >2026-11-20\n## Perso\n### Plus tard\n- [ ] c >2026-01-01\n- [ ] d >2026-06-01')),
  '# S\n\n## À faire\n## En attente\n### 🔵 En attente · plus tard\n- [ ] 🔵 a >2026-11-20\n## Perso\n### Plus tard\n- [ ] c >2026-01-01\n- [ ] d >2026-06-01');
eq('rangement : cochée vers Terminé avec sa sous-ligne à retours doux et sa sous-tâche',
  body(tidy('# S\n## À faire\n- [x] 01/11/2026: a >2026-11-01\n\t> 02/11/2026: relance 03/11/2026: fait\n\t- [ ] sous-tâche\n- [ ] b >2026-11-20\n## En attente\n## Terminé\n- [x] vieux')).split('\n').slice(-4),
  ['- [x] 01/11/2026: a >2026-11-01', '\t> 02/11/2026: relance 03/11/2026: fait', '\t- [ ] sous-tâche', '- [x] vieux']);
eq('rangement : annulée vers Annulé existant, en tête, lignes vides de fin retirées',
  body(tidy('# S\n## À faire\n- [-] 01/11/2026: 🔴 a >2026-11-01\n\t> abandon\n\n- [ ] b >2026-11-20\n## En attente\n## Terminé\n## Annulé\n- [-] vieux\n')),
  '# S\n\n## À faire\n### 🔵 À faire · plus tard\n- [ ] 🔵 b >2026-11-20\n## En attente\n## Terminé\n## Annulé\n- [-] 01/11/2026: a >2026-11-01\n\t> abandon\n- [-] vieux\n');
// --- reclassement par verbe -------------------------------------------------
const rc = (s) => body(tidy(s, { verb: 'Suivre' }));
eq('reclassement : « Répondre » d\'En attente vers À faire, sous-lignes, sous-tâche et échéance gardées',
  rc('# S\n## À faire\n- [ ] 01/11/2026: 🔵 Relancer x >2026-12-20\n## En attente\n- [ ] 01/11/2026: 🔴 Répondre à a >2026-11-01\n\t> 02/11/2026: vu\n\t- [ ] sous-tâche\n\n- [ ] 02/11/2026: 🔵 Suivre b >2026-12-20\n## Terminé'),
  rc('# S\n## À faire\n- [ ] 01/11/2026: Relancer x >2026-12-20\n- [ ] 01/11/2026: Répondre à a >2026-11-01\n\t> 02/11/2026: vu\n\t- [ ] sous-tâche\n## En attente\n- [ ] 02/11/2026: Suivre b >2026-12-20\n## Terminé'));
eq('reclassement : « suivre » (casse ignorée) d\'À faire vers En attente, priorité et pastille comprises',
  rc('# S\n## À faire\n- [ ] !! 01/11/2026: 🔴 suivre a >2026-11-01\n- [ ] b >2026-11-01\n## En attente\n## Terminé').split('\n').slice(-6),
  ['### 🔴 À faire · retard > 7 j', '- [ ] 🔴 b >2026-11-01', '## En attente', '### 🔴 En attente · retard > 7 j', '- [ ] !! 01/11/2026: 🔴 suivre a >2026-11-01', '## Terminé']);
eq('reclassement : « Suivi » n\'est pas « Suivre », fermées et sous-tâches indentées laissées',
  rc('# S\n## À faire\n## En attente\n- [ ] Suivre a\n\t- [ ] répondre\n- [x] Répondre b\n- [ ] Suivi c\n## Terminé').includes('## À faire\n### ⚪ À faire · sans échéance\n- [ ] ⚪ Suivi c\n## En attente\n### ⚪ En attente · sans échéance\n- [ ] ⚪ Suivre a\n\t- [ ] répondre\n## Terminé\n- [x] Répondre b'), true);
eq('reclassement : sans verbe, rien ne bouge',
  body(tidy('# S\n## À faire\n## En attente\n- [ ] Répondre a\n## Terminé')).includes('## En attente\n### ⚪ En attente · sans échéance\n- [ ] ⚪ Répondre a'), true);
eq('reclassement : idempotent', rc(rc('# S\n## À faire\n- [ ] Suivre a >2026-11-01\n## En attente\n- [ ] Répondre b\n## Terminé')),
  rc('# S\n## À faire\n- [ ] Suivre a >2026-11-01\n## En attente\n- [ ] Répondre b\n## Terminé'));
// --- pastilles d'échéance ---------------------------------------------------
const today = D(2026, 11, 9, 23, 30); // lundi soir : seule la date compte
eq('pastille : J+8, bleue', dueBadge('2026-11-17', today), '🔵');
eq('pastille : J+7, jaune', dueBadge('2026-11-16', today), '🟡');
eq('pastille : J+1, jaune', dueBadge('2026-11-10', today), '🟡');
eq('pastille : aujourd\'hui, violette', dueBadge('2026-11-09', today), '🟣');
eq('pastille : J-1, orange', dueBadge('2026-11-08', today), '🟠');
eq('pastille : J-7, orange', dueBadge('2026-11-02', today), '🟠');
eq('pastille : J-8, rouge', dueBadge('2026-11-01', today), '🔴');
eq('pastille : sans échéance, blanche', dueBadge('', today), '⚪');
eq('pastille : J+7 à travers le changement d\'heure', dueBadge('2026-03-30', D(2026, 3, 23, 0, 30)), '🟡');
eq('pastille : après date de création et priorité',
  markTask('- [ ] !!! 28/10/2026: Suivre @bob [@: devis](u) >2026-10-30', today),
  '- [ ] !!! 28/10/2026: 🔴 Suivre @bob [@: devis](u) >2026-10-30');
eq('pastille : remplacée', markTask('- [ ] 28/10/2026: 🔴 Suivre >2026-11-12', today), '- [ ] 28/10/2026: 🟡 Suivre >2026-11-12');
eq('pastille : bleue si lointaine', markTask('- [ ] 28/10/2026: 🟡 Suivre >2026-12-12', today), '- [ ] 28/10/2026: 🔵 Suivre >2026-12-12');
eq('pastille : blanche sans échéance', markTask('- [ ] 28/10/2026: Suivre [🌐 page](u)', today), '- [ ] 28/10/2026: ⚪ Suivre [🌐 page](u)');
eq('pastille : blanche avec sélecteur de variante remplacée', markTask('- [ ] 28/10/2026: ⚪\uFE0F Suivre >2026-11-09', today), '- [ ] 28/10/2026: 🟣 Suivre >2026-11-09');
eq('pastille : violette remplacée le lendemain', markTask('- [ ] 28/10/2026: 🟣 Suivre >2026-11-08', today), '- [ ] 28/10/2026: 🟠 Suivre >2026-11-08');
eq('pastille : retirée si cochée et sans échéance', markTask('- [x] ⚪ Suivre', today), '- [x] Suivre');
eq('pastille : retirée si cochée', markTask('- [x] 28/10/2026: 🔴 Suivre >2026-10-01', today), '- [x] 28/10/2026: Suivre >2026-10-01');
eq('pastille : retirée si annulée', markTask('- [-] 🟠 Suivre >2026-11-05', today), '- [-] Suivre >2026-11-05');
eq('pastille : sans date de création', markTask('* [ ] !! Suivre >2026-11-05', today), '* [ ] !! 🟠 Suivre >2026-11-05');
eq('pastille : >today, violette', markTask('- [ ] 28/10/2026: ⚪ Suivre >today', today), '- [ ] 28/10/2026: 🟣 Suivre >today');
eq('pastille : >todayx n\'est pas une échéance', markTask('- [ ] Suivre >todayx', today), '- [ ] ⚪ Suivre >todayx');
eq('pastille : >today après une date, aujourd\'hui', markTask('- [ ] Suivre >2026-10-01 >today', today), '- [ ] 🟣 Suivre >2026-10-01 >today');
eq('rangement : >today dans « aujourd\'hui », avant J+1, texte gardé',
  body(sortFollow('# W\n## À faire\n- [ ] b >2026-11-10\n- [ ] a >today\n- [ ] c\n## En attente', { today })).split('\n').slice(3, 6),
  ['### 🟣 À faire · aujourd\'hui', '- [ ] 🟣 a >today', '']);
eq('pastille : idempotente', markTask(markTask('- [ ] 01/11/2026: a >2026-11-05', today), today), '- [ ] 01/11/2026: 🟠 a >2026-11-05');
eq('rangement + pastilles : sections rangées seulement, sous-tâche indentée suivie',
  body(sortFollow('# W\n## À faire\n## En attente\n- [ ] 01/10/2026: a >2026-10-01\n\t- [ ] sous-tâche >2026-10-01\n## Terminé\n- [ ] 01/09/2026: b >2026-09-01',
    { add: { section: 'En attente', line: '- [ ] 09/11/2026: c >2026-11-11' }, today })),
  '# W\n\n## À faire\n## En attente\n### 🔴 En attente · retard > 7 j\n- [ ] 01/10/2026: 🔴 a >2026-10-01\n\t- [ ] sous-tâche >2026-10-01\n' +
    '\n### 🟡 En attente · 7 prochains jours\n- [ ] 09/11/2026: 🟡 c >2026-11-11\n## Terminé\n- [ ] 01/09/2026: b >2026-09-01');
eq('rangement + pastilles : retirées des tâches finies de Terminé et Annulé, pas des ouvertes hors sections rangées',
  body(sortFollow('# W\n## À faire\n## En attente\n## Terminé\n- [x] 01/09/2026: 🔴 b >2026-09-01 @done(2026-09-02 10:00)\n' +
    '## Annulé\n- [-] 11/06/2026: 🟠 c >2026-06-12\n## Perso\n- [ ] 🔴 d >2026-01-01', { today })),
  '# W\n\n## À faire\n## En attente\n## Terminé\n- [x] 01/09/2026: b >2026-09-01 @done(2026-09-02 10:00)\n' +
    '## Annulé\n- [-] 11/06/2026: c >2026-06-12\n## Perso\n- [ ] 🔴 d >2026-01-01');
// --- résolution (fex) ---------------------------------------------------------
const now = D(2026, 11, 10, 9, 5);
const toResolve = [
  '# W',
  '## À faire',
  '- [ ] 05/11/2026: 🔴 Relancer z KEYRES0000000000) >2026-10-31',
  '- [ ] 05/11/2026: 🟡 Relancer y >2026-11-12',
  '## En attente',
  '- [ ] 01/11/2026: 🟠 Suivre a [@: x](https://mail.google.com/mail/u/0/#inbox/KEYRES0000000000) >2026-11-05',
  '\t> 04/11/2026: relancé',
  '',
  '- [ ] 02/11/2026: 🔵 Suivre b >2026-12-20',
  '- [x] 01/10/2026: Suivre déjà fait KEYRES0000000000 >2026-10-02',
  '* [ ] !! 03/11/2026: Suivre doublon KEYRES0000000000) >2026-11-12',
  '## Terminé',
  '- [x] vieux @done(2026-10-01 10:00)',
  '## Annulé',
  '- [-] annulé KEYRES0000000000)',
].join('\n');
eq('résolution : toutes les tâches ouvertes des deux sections, sous-lignes, en tête de Terminé', closeFollow(toResolve, 'KEYRES0000000000', now), {
  content: [
    '# W',
    '',
    '| À faire (1) | 🔴 — | 🟠 — | 🟣 — | ' +
      '🟡 [ 1 ](noteplan://x-callback-url/openNote?noteTitle=W%23%F0%9F%9F%A1%20%C3%80%20faire%20%C2%B7%207%20prochains%20jours) | 🔵 — | ⚪ — |',
    RULE,
    '| En attente (1) | 🔴 — | 🟠 — | 🟣 — | 🟡 — | ' +
      '🔵 [ 1 ](noteplan://x-callback-url/openNote?noteTitle=W%23%F0%9F%94%B5%20En%20attente%20%C2%B7%20plus%20tard) | ⚪ — |',
    LEGEND,
    '',
    '## À faire',
    '### 🟡 À faire · 7 prochains jours',
    '- [ ] 05/11/2026: 🟡 Relancer y >2026-11-12',
    '## En attente',
    '### 🔵 En attente · plus tard',
    '- [ ] 02/11/2026: 🔵 Suivre b >2026-12-20',
    '## Terminé',
    '- [x] 05/11/2026: Relancer z KEYRES0000000000) >2026-10-31 @done(2026-11-10 09:05)',
    '- [x] 01/11/2026: Suivre a [@: x](https://mail.google.com/mail/u/0/#inbox/KEYRES0000000000) >2026-11-05 @done(2026-11-10 09:05)',
    '\t> 04/11/2026: relancé',
    '- [x] 01/10/2026: Suivre déjà fait KEYRES0000000000 >2026-10-02',
    '* [x] !! 03/11/2026: Suivre doublon KEYRES0000000000) >2026-11-12 @done(2026-11-10 09:05)',
    '- [x] vieux @done(2026-10-01 10:00)',
    '## Annulé',
    '- [-] annulé KEYRES0000000000)',
  ].join('\n'),
  count: 3,
});
eq('résolution : absente, rien ne change', closeFollow(toResolve, 'KEYNONE000000000', now), { content: toResolve, count: 0 });
eq('résolution : clé préfixe ignorée', closeFollow(toResolve, 'KEYRES000000000', now).count, 0);
eq('résolution : créée résolue, section Terminé ajoutée',
  body(closeFollow('# W\n## À faire\n## En attente\n- [ ] 01/11/2026: Suivre a >2026-11-20\n\n',
    'KEYNEW0000000000', now, { newLine: '- [ ] 10/11/2026: Suivre @bob [@: y](https://mail.google.com/mail/u/0/#inbox/KEYNEW0000000000)' }).content),
  '# W\n\n## À faire\n## En attente\n### 🔵 En attente · plus tard\n- [ ] 01/11/2026: 🔵 Suivre a >2026-11-20\n\n## Terminé\n' +
    '- [x] 10/11/2026: Suivre @bob [@: y](https://mail.google.com/mail/u/0/#inbox/KEYNEW0000000000) @done(2026-11-10 09:05)\n');
eq('résolution : dernière tâche, la ligne vide avant Terminé reste',
  body(closeFollow('# W\n## À faire\n## En attente\n- [ ] a >2026-12-01\n- [ ] b KEYEND0000000000 >2026-11-01\n\n## Terminé\n', 'KEYEND0000000000', now).content),
  '# W\n\n## À faire\n## En attente\n### 🔵 En attente · plus tard\n- [ ] 🔵 a >2026-12-01\n\n## Terminé\n- [x] b KEYEND0000000000 >2026-11-01 @done(2026-11-10 09:05)\n');
eq('résolution : dans une sous-section de tranche',
  closeFollow(tidy('# W\n## À faire\n## En attente\n- [ ] a KEYSUB0000000000 >2026-11-01'), 'KEYSUB0000000000', now).count, 1);
const tail = (r, n) => r.content.split('\n').slice(-n);
eq('résolution avec libellé : entrée sur la plus récente, les autres seulement cochées',
  tail(closeFollow(toResolve, 'KEYRES0000000000', now, { text: 'réglé' }), 10).slice(0, 6), [
    '## Terminé',
    '- [x] 05/11/2026: Relancer z KEYRES0000000000) >2026-10-31 @done(2026-11-10 09:05)',
    '\t> 10/11/2026: réglé',
    '- [x] 01/11/2026: Suivre a [@: x](https://mail.google.com/mail/u/0/#inbox/KEYRES0000000000) >2026-11-05 @done(2026-11-10 09:05)',
    '\t> 04/11/2026: relancé',
    '- [x] 01/10/2026: Suivre déjà fait KEYRES0000000000 >2026-10-02',
  ]);
eq('résolution avec libellé : à la suite de la citation existante',
  tail(closeFollow('# W\n## À faire\n## En attente\n- [ ] 01/11/2026: a KEYHIS0000000000 >2026-11-05\n\t> 04/11/2026: relancé\n## Terminé',
    'KEYHIS0000000000', now, { text: 'réglé' }), 2),
  ['- [x] 01/11/2026: a KEYHIS0000000000 >2026-11-05 @done(2026-11-10 09:05)', '\t> 04/11/2026: relancé 10/11/2026: réglé']);
eq('résolution : libellé vide ou blanc, pas d\'entrée',
  closeFollow(toResolve, 'KEYRES0000000000', now, { text: '  ' }), closeFollow(toResolve, 'KEYRES0000000000', now));
eq('annulation : annulées sans @done, en tête d\'Annulé avec leurs sous-lignes', tail(closeFollow(toResolve, 'KEYRES0000000000', now, { cancel: true }), 6), [
  '## Annulé',
  '- [-] 05/11/2026: Relancer z KEYRES0000000000) >2026-10-31',
  '- [-] 01/11/2026: Suivre a [@: x](https://mail.google.com/mail/u/0/#inbox/KEYRES0000000000) >2026-11-05',
  '\t> 04/11/2026: relancé',
  '* [-] !! 03/11/2026: Suivre doublon KEYRES0000000000) >2026-11-12',
  '- [-] annulé KEYRES0000000000)',
]);
eq('annulation : créée annulée avec son entrée en fin d\'À faire (le texte de tête reste), section Annulé ajoutée',
  tail(closeFollow('# W\n## À faire\nintro\n## En attente\n## Terminé\n- [x] vieux', 'KEYNEW0000000000', now,
    { cancel: true, text: 'plus d\'actualité', newLine: '- [ ] 10/11/2026: Suivre [@: y](u/KEYNEW0000000000)' }), 10), [
    '## À faire', 'intro', '## En attente', '## Terminé', '- [x] vieux', '', '## Annulé',
    '- [-] 10/11/2026: Suivre [@: y](u/KEYNEW0000000000)', '\t> 10/11/2026: plus d\'actualité', '',
  ]);
eq('résolution : hors sections rangées ignorée',
  closeFollow('# W\n## À faire\n## En attente\n## Perso\n- [ ] p KEYOUT0000000000)', 'KEYOUT0000000000', now).count, 0);
// --- archivage (feg) -----------------------------------------------------------
const archDay = D(2026, 11, 20, 10);
const cancelledN = (n) => Array.from({ length: n }, (_, i) => '- [-] annulée ' + (i + 1));
const toArchive = [
  '# Suivi',
  '## À faire',
  '- [ ] a >2026-11-25',
  '## Terminé',
  'note perso',
  '- [x] récente @done(2026-11-13 09:00)',
  '- [x] vieille @done(2026-11-12 18:30)',
  '\t> 05/11/2026: relance  10/11/2026: ok',
  '\t- [ ] sous-tâche',
  '- [x] sans date',
  '- [x] 2025 @done(2025-12-31 08:00)',
  '- [-] égarée',
  '',
  '## Annulé',
].concat(cancelledN(12), ['\t> sous-ligne de 12', '']);
const arch = archiveFollow(toArchive.join('\n'), archDay);
eq('archivage : Terminé garde les cochées de 7 j au plus, Annulé ses 10 premières', arch.content.split('\n'), [
  '# Suivi', '## À faire', '- [ ] a >2026-11-25', '## Terminé', 'note perso',
  '- [x] récente @done(2026-11-13 09:00)', '- [-] égarée', '', '## Annulé',
].concat(cancelledN(10), ['']));
eq('archivage : par année décroissante, sous-lignes emportées, dates', arch.archives, [
  { year: '2026', items: [
    { date: '2026-11-12 18:30', lines: ['- [x] vieille @done(2026-11-12 18:30)', '\t> 05/11/2026: relance  10/11/2026: ok', '\t- [ ] sous-tâche'] },
    { date: '2026-11-20', lines: ['- [x] sans date'] },
    { date: '2026-11-20', lines: ['- [-] annulée 11'] },
    { date: '2026-11-20', lines: ['- [-] annulée 12', '\t> sous-ligne de 12'] },
  ] },
  { year: '2025', items: [{ date: '2025-12-31 08:00', lines: ['- [x] 2025 @done(2025-12-31 08:00)'] }] },
]);
eq('archivage : rien à archiver, note inchangée', archiveFollow(arch.content, archDay), { content: arch.content, archives: [] });
eq('archivage : sans sections fermées', archiveFollow('# Suivi\n## À faire\n', archDay), { content: '# Suivi\n## À faire\n', archives: [] });
eq('archives : titre', archiveTitle('Suivi', '2026'), 'Suivi — Archives 2026');
const A26 = 'Suivi — Archives 2026';
const it = (date, ...lines) => ({ date, lines });
eq('archives : création, mois récents en tête, plus récentes en tête',
  mergeArchive(null, A26, [it('2026-10-02 08:00', '- [x] oct'), it('2026-11-03', '- [-] nov 3'), it('2026-11-12 18:30', '- [x] nov 12', '\t> sous')]),
  '# Suivi — Archives 2026\n\n## novembre 2026\n- [x] nov 12\n\t> sous\n- [-] nov 3\n\n## octobre 2026\n- [x] oct\n');
const arch26 = '# Suivi — Archives 2026\n\n## novembre 2026\n- [x] nov 12\n\n## septembre 2026\n- [x] sept\n';
eq('archives : ajout en tête d\'un mois existant, mois manquant à sa place, mois plus ancien en fin',
  mergeArchive(arch26, A26, [it('2026-11-20', '- [-] nov 20'), it('2026-10-01', '- [x] oct'), it('2026-08-31', '- [x] août')]),
  '# Suivi — Archives 2026\n\n## novembre 2026\n- [-] nov 20\n- [x] nov 12\n\n## octobre 2026\n- [x] oct\n\n## septembre 2026\n- [x] sept\n\n## août 2026\n- [x] août\n');
eq('archives : tâche déjà archivée non recopiée', mergeArchive(arch26, A26, [it('2026-11-12 18:30', '- [x] nov 12')]), arch26);
eq('archives : ce que tu as ajouté reste', mergeArchive('# Suivi — Archives 2026\nintro', A26, [it('2026-11-01', '- [-] x')]),
  '# Suivi — Archives 2026\nintro\n\n## novembre 2026\n- [-] x\n');
// --- complément (fe sur un message déjà suivi) -------------------------------
eq('doublon : la plus récente si plusieurs',
  findOpenTask('- [ ] 01/10/2026: a KEYTWO\n- [ ] 05/10/2026: b KEYTWO\n- [ ] 03/10/2026: c KEYTWO\n- [ ] sans date KEYTWO', 'KEYTWO'),
  { created: '05/10/2026', index: 1 });
const toComplete = [
  '# Suivi',
  '## À faire',
  '- [ ] 01/11/2026: relancer x KEYCPL0000000000) >2026-11-05',
  '- [ ] 02/11/2026: sans échéance KEYNODUE00000000)',
  '## En attente',
  '- [ ] !! 26/05/2026: Suivre @a [@: m](https://mail.google.com/mail/u/0/#inbox/KEYWAIT000000000) >2026-11-26',
  '\t> 19/10/2026: relance @a',
  '- [ ] 02/11/2026: Suivre b >2026-11-20',
  '## Terminé',
].join('\n');
const cpl = (key, o) => completeFollow(toComplete, key, Object.assign({ text: '', prio: '', days: null, waitingDays: 2, now }, o));
const waitDone = cpl('KEYWAIT000000000', { text: 'relance faite' });
eq('complément : en attente, à la suite de la citation après un retour doux, délai d\'attente, priorité gardée, rangée', body(waitDone.content).split('\n'), [
  '# Suivi', '', '## À faire',
  '### 🟠 À faire · retard ≤ 7 j', '- [ ] 01/11/2026: 🟠 relancer x KEYCPL0000000000) >2026-11-05',
  '', '### ⚪ À faire · sans échéance', '- [ ] 02/11/2026: ⚪ sans échéance KEYNODUE00000000)',
  '## En attente',
  '### 🟡 En attente · 7 prochains jours',
  '- [ ] !! 26/05/2026: 🟡 Suivre @a [@: m](https://mail.google.com/mail/u/0/#inbox/KEYWAIT000000000) >2026-11-12',
  '\t> 19/10/2026: relance @a\u202810/11/2026: relance faite',
  '', '### 🔵 En attente · plus tard', '- [ ] 02/11/2026: 🔵 Suivre b >2026-11-20',
  '## Terminé',
]);
const meta = (r) => ({ created: r.created, section: r.section, due: dates.isoDate(r.due) });
eq('complément : tâche, section et échéance renvoyées', meta(waitDone), { created: '26/05/2026', section: 'En attente', due: '2026-11-12' });
const todoDone = cpl('KEYCPL0000000000', { prio: '!!!', days: 3 });
eq('complément : à faire, jours donnés, priorité posée, « relance » sans texte', body(todoDone.content).split('\n').slice(3, 6), [
  '### 🟡 À faire · 7 prochains jours', '- [ ] !!! 01/11/2026: 🟡 relancer x KEYCPL0000000000) >2026-11-13', '\t> 10/11/2026: relance']);
eq('complément : 3 jours ouvrés depuis un mardi', meta(todoDone).due, '2026-11-13');
eq('complément : échéance ajoutée si absente, priorité remplacée',
  body(cpl('KEYNODUE00000000', { text: 'vu', prio: '!' }).content).split('\n').slice(6, 9),
  ['### 🟣 À faire · aujourd\'hui', '- [ ] ! 02/11/2026: 🟣 sans échéance KEYNODUE00000000) >2026-11-10', '\t> 10/11/2026: vu']);
eq('complément : priorité existante remplacée', cpl('KEYWAIT000000000', { prio: '!' }).content.includes('- [ ] ! 26/05/2026:'), true);
eq('complément : absente, null', cpl('KEYNONE000000000', {}), null);
eq('complément : dernière sous-ligne pas une citation, nouvelle sous-ligne',
  completeFollow('# S\n## À faire\n## En attente\n- [ ] a KEYSUB2000000000 >2026-11-20\n\t> 01/11/2026: vu\n\t- [ ] sous-tâche', 'KEYSUB2000000000',
    { text: 'ok', prio: '', days: 5, waitingDays: 2, now }).content.split('\n').slice(-3),
  ['\t> 01/11/2026: vu', '\t- [ ] sous-tâche', '\t> 10/11/2026: ok']);
eq('complément : échéance après un retour doux sur la ligne de la tâche',
  completeFollow('# S\n## À faire\n- [ ] a KEYSOFT000000000) suite >2026-11-01\n## En attente', 'KEYSOFT000000000',
    { text: '', prio: '', days: 1, waitingDays: 2, now }).content.includes('KEYSOFT000000000) suite >2026-11-11\n\t> 10/11/2026: relance'), true);
eq('complément : date donnée, prioritaire sur le délai de la section',
  meta(cpl('KEYWAIT000000000', { date: new Date(2026, 11, 24) })).due, '2026-12-24');
eq('complément : >>today remplacée en entier',
  completeFollow('# S\n## À faire\n- [ ] a KEYTODAY10000000) >>today\n## En attente', 'KEYTODAY10000000',
    { text: '', prio: '', days: 1, waitingDays: 2, now }).content.includes('KEYTODAY10000000) >2026-11-11\n'), true);
eq('complément : today, échéance remplacée par >>today',
  completeFollow('# S\n## À faire\n- [ ] a KEYTODAY20000000) >2026-11-01\n## En attente', 'KEYTODAY20000000',
    { text: '', prio: '', days: null, date: TODAY, waitingDays: 2, now }).content.includes('KEYTODAY20000000) >>today\n'), true);
eq('complément : today, ajoutée si absente',
  completeFollow('# S\n## À faire\n- [ ] a KEYTODAY30000000)\n## En attente', 'KEYTODAY30000000',
    { text: '', prio: '', days: null, date: TODAY, waitingDays: 2, now }).content.includes('KEYTODAY30000000) >>today\n'), true);
eq('rangement : >>today dans « aujourd\'hui »', markTask('- [ ] Suivre >>today', today), '- [ ] 🟣 Suivre >>today');
eq('complément : >today remplacée par la nouvelle échéance',
  completeFollow('# S\n## À faire\n- [ ] a KEYTODAY00000000) >today\n## En attente', 'KEYTODAY00000000',
    { text: '', prio: '', days: 1, waitingDays: 2, now }).content.includes('KEYTODAY00000000) >2026-11-11\n'), true);
eq('complément : section et délai d\'après le verbe, tâche renommée reclassée',
  meta(completeFollow('# S\n## À faire\n## En attente\n- [ ] 01/11/2026: Répondre a KEYVERB000000000) >2026-11-01\n## Terminé', 'KEYVERB000000000',
    { text: '', prio: '', days: null, waitingDays: 2, now, verb: 'Suivre' })), { created: '01/11/2026', section: 'À faire', due: '2026-11-10' });
eq('rangement : échéance = dernier >date, retour doux compris',
  body(tidy('# S\n## À faire\n## En attente\n- [ ] a >2026-11-20 puis >2026-11-01')).split('\n').slice(4, 5), ['### 🔴 En attente · retard > 7 j']);
const L = (name, inNav = false) => ({ name, inNav });
eq('libellés : système ignorés', gmail.userLabels([L('Boîte de réception'), L('projets/a'), L('Inbox'), L('brouillons'), L('Messages envoyés')]), ['projets/a']);
eq('libellés : aucun à soi', gmail.userLabels([L('Boîte de réception'), L('Drafts')]), []);
eq('libellés : nom système mais dans la barre latérale', gmail.userLabels([L('En attente', true)]), ['En attente']);
eq('libellés : nom proche d\'un système', gmail.userLabels([L('Brouillons/vieux')]), ['Brouillons/vieux']);
// --- onglet actif de Wavebox (faux navigateur) ----------------------------------
// Fenêtres dans l'ordre d'empilement ; windows()/windows[i], tabs()/tabs[i] comme en JXA.
const tabOf = (url, title = '') => ({ url: () => url, title: () => title });
const winOf = (tabs, active = 0) => {
  const list = Object.assign(() => tabs, tabs);
  return { tabs: list, activeTab: tabs[active] };
};
const fakeBrowser = (...wins) => ({ windows: Object.assign(() => wins, wins) });
const meet = winOf([tabOf('about:blank')]); // vignette flottante d'une visio Meet
const gmailT = tabOf('https://mail.google.com/mail/u/0/#inbox', 'Boîte de réception');
const jira = tabOf('https://exemple.test/browse/ABC-1', 'Ticket');
const gmailSpec = { url: 'https://mail.google.com/', title: '' };
eq('onglet actif : fenêtre de premier plan', wavebox.activeTab(fakeBrowser(winOf([gmailT, jira], 1)), gmailSpec).url(), jira.url());
eq('onglet actif : vignette Meet devant, onglet de la fenêtre suivante',
  wavebox.activeTab(fakeBrowser(meet, winOf([gmailT, jira], 1)), gmailSpec).url(), jira.url());
eq('onglet actif : tout vide, repli sur Gmail',
  wavebox.activeTab(fakeBrowser(meet, winOf([tabOf('about:blank'), gmailT], 0)), gmailSpec).url(), gmailT.url());
eq('onglet actif : tout vide, sans Gmail', wavebox.activeTab(fakeBrowser(meet), gmailSpec).url(), 'about:blank');
eq('doublon : marqueur *, sans date', findOpenTask(note, 'KEYSTAR0000000000'), { created: '', index: 3 });
const web = `- [ ] 03/11/2026: Suivre [🌐 Ticket](https://exemple.test/browse/ABC-12) >2026-11-05
- [ ] 03/11/2026: Suivre [🌐 Vue](https://exemple.test/view?id=2&x=1) >2026-11-05
- [ ] 03/11/2026: Suivre [#️⃣ #dev](https://exemple.slack.com/archives/C01/p1700000000999999?thread_ts=1700000000.123456&cid=C01) >2026-11-05`;
eq('doublon : URL de page exacte', findOpenTask(web, 'https://exemple.test/browse/ABC-12'), { created: '03/11/2026', index: 0 });
eq('doublon : URL préfixe d\'une autre (…/ABC-1)', findOpenTask(web, 'https://exemple.test/browse/ABC-1'), null);
eq('doublon : URL parente (…/browse)', findOpenTask(web, 'https://exemple.test/browse'), null);
eq('doublon : URL avec paramètres', findOpenTask(web, 'https://exemple.test/view?id=2&x=1'), { created: '03/11/2026', index: 1 });
eq('doublon : autre valeur de paramètre', findOpenTask(web, 'https://exemple.test/view?id=20'), null);
eq('doublon : réponse de fil Slack', findOpenTask(web, 'p1700000000999999'), { created: '03/11/2026', index: 2 });
eq('doublon : identifiant Slack préfixe', findOpenTask(web, 'p170000000099999'), null);
eq('doublon : absent', findOpenTask(note, 'KEYNONE0000000000'), null);
eq('doublon : sans clé (page web)', findOpenTask(note, ''), null);
eq('doublon : note absente', findOpenTask(null, 'KEYOPEN0000000000'), null);

// --- source Gmail --------------------------------------------------------------
eq('cleanUrl label + compose',
  gmail.cleanUrl('https://mail.google.com/mail/u/0/#label/.Projets%2FAlpha/FMfcgzAAAAbbbbCCCCddddEEEEffffGGGG?compose=new'),
  'https://mail.google.com/mail/u/0/#inbox/FMfcgzAAAAbbbbCCCCddddEEEEffffGGGG');
eq('threadKey depuis un libellé', gmail.threadKey('https://mail.google.com/mail/u/1/#label/.Projets%2FAlpha/FMfcgzAAAAbbbbCCCCddddEEEEffffGGGG?compose=new'),
  'FMfcgzAAAAbbbbCCCCddddEEEEffffGGGG');
eq('threadKey URL nettoyée', gmail.threadKey('https://mail.google.com/mail/u/0/#inbox/FMfcgzAAAAbbbbCCCCddddEEEEffffGGGG'),
  'FMfcgzAAAAbbbbCCCCddddEEEEffffGGGG');
eq('threadKey id hexadécimal', gmail.threadKey('https://mail.google.com/mail/u/0/#search/devis/18c2f0a1b2c3d4e5'), '18c2f0a1b2c3d4e5');
eq('threadKey liste (pas de conversation)', gmail.threadKey('https://mail.google.com/mail/u/0/#inbox'), '');
eq('threadKey liste paginée', gmail.threadKey('https://mail.google.com/mail/u/0/#inbox/p2'), '');
eq('followKey conversation Gmail', gmail.followKey('https://mail.google.com/mail/u/1/#inbox/FMfcgzAAAAbbbbCCCCddddEEEEffffGGGG'),
  'FMfcgzAAAAbbbbCCCCddddEEEEffffGGGG');
eq('followKey liste Gmail -> rien', gmail.followKey('https://mail.google.com/mail/u/0/#inbox'), '');
eq('followKey page web -> URL', gmail.followKey('https://exemple.test/view?id=2&x=1#s'), 'https://exemple.test/view?id=2&x=1#s');
eq('threadKey hors Gmail', gmail.threadKey('https://example.com/a/FMfcgzAAAAbbbbCCCCddddEEEEffffGGGG'), '');
eq('cleanUrl hors Gmail inchangée', gmail.cleanUrl('https://example.com/a'), 'https://example.com/a');
eq('titre : Re:, crochets, suffixe du compte',
  gmail.cleanTitle('Re: [JIRA] point - moi@exemple.fr - Messagerie Exemple'), '{JIRA} point');
eq('titre : suffixe Gmail grand public',
  gmail.cleanTitle('Boîte de réception (12) - moi@gmail.com - Gmail'), 'Boîte de réception (12)');
eq('titre sans suffixe inchangé', gmail.cleanTitle('Budget - version 2'), 'Budget - version 2');
eq('tabLink page web', gmail.tabLink('https://example.com/a', 'Example'), '[🌐 Example](https://example.com/a)');
eq('tabLink mail',
  gmail.tabLink('https://mail.google.com/mail/u/0/#inbox/FMfcgzAAAAbbbbCCCCddddEEEEffffGGGG', 'Devis - moi@exemple.fr - Gmail'),
  '[@: Devis](https://mail.google.com/mail/u/0/#inbox/FMfcgzAAAAbbbbCCCCddddEEEEffffGGGG)');

// --- auteur des conversations Gmail -----------------------------------------
const aliases = gmail.parseAliases(`# collègues
alice.martin@exemple.fr = @alice
  Bruno.Petit@Exemple.fr:bp

ligne invalide
chloe@exemple.fr = @chloe   # commentaire`);
eq('table d\'alias : formats, casse, @ manquant, commentaires', aliases,
  { 'alice.martin@exemple.fr': '@alice', 'bruno.petit@exemple.fr': '@bp', 'chloe@exemple.fr': '@chloe' });
eq('table vide', gmail.parseAliases(''), {});
eq('auteur dans la table (casse de l\'adresse ignorée)',
  gmail.authorTag({ email: 'Alice.Martin@exemple.fr', name: 'Alice Martin' }, aliases), '@alice');
eq('auteur inconnu -> @prénom_nom sans accents',
  gmail.authorTag({ email: 'emilie@ailleurs.fr', name: 'Émilie Dupré-Lefèvre' }, aliases), '@emilie_dupre_lefevre');
eq('auteur inconnu sans nom -> partie locale',
  gmail.authorTag({ email: 'no-reply.service@ailleurs.fr', name: '' }, aliases), '@no_reply_service');
eq('pas d\'auteur (hors conversation)', gmail.authorTag(null, aliases), '');
const ME = 'moi@exemple.fr', A = { email: 'a@exemple.fr', name: 'A' }, B = { email: 'b@exemple.fr', name: 'B' }, I = { email: 'Moi@Exemple.fr', name: 'Moi' };
eq('auteur : dernier expéditeur qui n\'est pas moi', gmail.pickAuthor({ me: ME, senders: [A, B, I], recipients: [A] }), B);
eq('auteur : dernier message d\'un autre', gmail.pickAuthor({ me: ME, senders: [I, A], recipients: [I] }), A);
eq('auteur : que moi, premier destinataire qui n\'est pas moi', gmail.pickAuthor({ me: ME, senders: [I, I], recipients: [I, B, A] }), B);
eq('auteur : que moi, sans destinataire', gmail.pickAuthor({ me: ME, senders: [I], recipients: [] }), null);
eq('auteur : mon adresse inconnue, premier expéditeur', gmail.pickAuthor({ me: '', senders: [I, A], recipients: [] }), I);
eq('auteur : hors conversation', gmail.pickAuthor(null), null);
const J = { email: 'Moi.Alias@Ailleurs.fr', name: 'Moi' };
eq('auteur : mes alias ne comptent pas', gmail.pickAuthor({ me: ME, senders: [A, J, I], recipients: [] }, ['moi.alias@ailleurs.fr']), A);
eq('auteur : alias seulement, adresse du compte inconnue', gmail.pickAuthor({ me: '', senders: [A, J], recipients: [] }, ['moi.alias@ailleurs.fr']), A);
eq('auteur : que mes alias, premier destinataire', gmail.pickAuthor({ me: ME, senders: [J], recipients: [J, I, B] }, ['moi.alias@ailleurs.fr']), B);
eq('mes adresses : lignes, virgules, casse', gmail.parseAddresses('A@x.fr, b@Y.fr\n\nc@z.fr; pas-une-adresse'), ['a@x.fr', 'b@y.fr', 'c@z.fr']);
eq('mes adresses : vide', gmail.parseAddresses(''), []);


// --- source Slack : buildMarkdown -------------------------------------------
const U = (id) => 'https://exemple.slack.com/archives/' + id + '/p1';
[
  ['canal public', { author: 'Alice Martin', channel: 'dev-web', ctype: 'channel', snippet: 'hello', url: U('C0000CANAL') },
    '[#️⃣ @AM - #dev-web - hello](' + U('C0000CANAL') + ')'],
  ['DM 1-1', { author: 'Bruno Petit', channel: 'Bruno Petit', ctype: 'im', snippet: 'ok pour moi', url: U('D0000DM11') },
    '[#️⃣ @BP - #DM-BP - ok pour moi](' + U('D0000DM11') + ')'],
  ['groupe mpim (id en C)', { author: 'Emma Roux', channel: 'Chloé Durand, David Leroy, Emma Roux, Farid Nasri', ctype: 'mpim', snippet: 'ça me va !', url: U('C0000GRP4') },
    '[#️⃣ @ER - #CD,DL,ER,FN - ça me va !](' + U('C0000GRP4') + ')'],
  ['bot mononyme', { author: 'GitHub', channel: 'deploys', ctype: 'channel', snippet: 'build ok', url: U('C99') },
    '[#️⃣ @GitHub - #deploys - build ok](' + U('C99') + ')'],
  ['sans auteur', { author: '', channel: 'random', ctype: '', snippet: '', url: U('C99') },
    '[#️⃣ #random](' + U('C99') + ')'],
  ['tout vide -> URL brute', { author: '', channel: '', ctype: '', snippet: '', url: U('C99') }, U('C99')],
  ['crochets et sauts de ligne', { author: 'A [b]', channel: 'g1', ctype: '', snippet: 'multi\n  ligne   et [crochets]', url: U('G42') },
    '[#️⃣ @AB - #g1 - multi ligne et crochets](' + U('G42') + ')'],
].forEach(([name, res, exp]) => eq('buildMarkdown ' + name, buildMarkdown(res), exp));

eq('messageKey lien markdown', messageKey('[#️⃣ @AM - #dev](https://exemple.slack.com/archives/C0000CANAL/p1700000000123456)'), 'p1700000000123456');
eq('messageKey message de fil', messageKey('https://exemple.slack.com/archives/C0000CANAL/p1700000000999999?thread_ts=1700000000.123456&cid=C0000CANAL'), 'p1700000000999999');
eq('messageKey URL sans permalien', messageKey('https://app.slack.com/client/T000/C000'), '');

const long = buildMarkdown({ author: 'X', channel: 'c', ctype: 'channel', snippet: 'a'.repeat(58) + '🚀🎉🔥 suite longue', url: U('C1') });
eq('troncature : emoji entier puis …', /a{58}🚀…\]/.test(long), true);

// --- bilan -------------------------------------------------------------------
function run() {
  failures.forEach((f) => console.log('ÉCHEC ' + f));
  console.log(passed + ' réussis, ' + failures.length + ' échec(s)');
  if (failures.length) $.exit(1);
}
