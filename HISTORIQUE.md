# Historique — 2609-alfred-jxa

Journal lisible de la conception et des évolutions, coécrit avec Claude Code.
Complète le [README](README.md), qui décrit l'état courant.

## Migration vers le monorepo (28/09/2026)

**Pourquoi** : le code JXA était dispersé (`GMail - Wavebox Actions` vivait
dans le dossier Alfred, hors de `~/dev`, sans versionnement) et dupliqué —
deux algorithmes de jours ouvrés divergents le week-end, des dates en UTC
(`toJSON()`, décalées d'un jour entre minuit et 2 h), trois façons de chercher
un onglet Wavebox. `GMail - Wavebox Actions` mêlait en outre six fonctions sans
rapport.

**Choix validés** (mode plan, un par un) :

| Sujet | Choix | Pourquoi |
|---|---|---|
| Emplacement | `~/dev/utils/2609-alfred-jxa/`, git | un seul repo pour les workflows JXA, convention de préfixe date |
| Partage | `require()` maison (`new Function`) | zéro build : modifier la lib agit tout de suite partout. Écartés : Script Libraries natives (redéploiement, objets JS mal transmis), étape de build (risque de code périmé) |
| Découpage | Follow (mail + Slack), Wavebox Tabs, Paste, Gmail Searches | un workflow par domaine ; `fe` et `fs` partagent le même code |
| Câblage | plist dans Alfred, scripts par chemin absolu, `make pull` | les préférences Alfred sont dans iCloud Drive, qui gère mal les liens symboliques |
| `fs` | même syntaxe que `fe` (`fs 2 !!! répondre`) | cohérence |
| Verbe | « Suivre » | comme les tâches Gmail existantes |
| Week-end | samedi/dimanche = lundi suivant, puis +N | comportement historique de `fe` ; aucune tâche un week-end |

**Déroulé** : sauvegarde des deux workflows (archivée hors du dépôt),
lib + 40 tests, puis nouveaux workflows créés désactivés à partir des objets
existants (UID et hotkeys conservés, aucun réimport), bascule en une fois
(ancien Gmail désactivé, pas supprimé). Parité vérifiée en exécutant l'ancien
et le nouveau code sur les mêmes entrées : lignes `fe` identiques, date `sdN`
identique, lien `::mp` sans l'espace parasite de tête qu'ajoutait l'ancien code.
Le dossier `~/dev/utils/2607-slack-get-link` a ensuite été mis à la Corbeille
(son contenu est archivé hors du dépôt).

**Changements de comportement voulus** :
- `fs` accepte priorité et action ; `fs abc` = action « abc » aujourd'hui
  (même règle permissive que `fe`, au lieu d'une erreur).
- Le week-end, `fs`, `sdN` et `fe` suivent la même règle (`fs 0` un samedi →
  lundi, ce n'est plus le samedi).
- `fs` respecte la configuration « note du jour / note Inbox » de Follow.
- `fe` et `⌥⇧T` affichent une notification de confirmation.
- Hyper+lettre sans onglet correspondant affiche une erreur au lieu de rien.

## Attente de retour et statut (03/11/2026)

**Besoin** : séparer les mails et messages Slack pour lesquels on attend
seulement une réponse de ceux sur lesquels il faut agir, et savoir depuis un
mail s'il est déjà suivi.

**Choix validés** :

| Sujet | Choix | Pourquoi |
|---|---|---|
| Aiguillage | selon l'action : vide ou commençant par le verbe par défaut (« Suivre », mot entier, casse ignorée) → note d'attente ; sinon → note du jour | pas de nouveaux keywords (`fed`, `fsd`… doubleraient les commandes à chaque canal) ; `fe 3 suivre devis` garde un commentaire |
| Note d'attente | une seule, tous canaux, configurable, ajout en tête avec `>AAAA-MM-JJ` | reprend le format de l'ancien mode Inbox ; NotePlan montre la tâche dans la note du jour de l'échéance |
| Délais par défaut | attente : configurable (2 jours ouvrés) ; action : aujourd'hui | une attente à J+0 est en retard tout de suite ; une action tapée sans délai est urgente |
| ⌥⇧T | toujours une action du jour (`--action`) | usage « à traiter aujourd'hui » |
| Verbe | configurable (`gca_conf_waiting_verb`) | il sert à la fois de texte par défaut et de marqueur d'attente |
| Mode Inbox | retiré (`gca_conf_mode_today`, `gca_conf_inbox_note`) | l'interrupteur global devient inutile une fois l'aiguillage fait tâche par tâche ; il n'était pas utilisé |
| Statut | `fes`/`fss` ouvrent la recherche NotePlan sur l'identifiant du message | le plus simple, couvre toutes les notes (du jour comprises) et montre les tâches faites. Écarté : un libellé ou une étoile Gmail (pilotage fragile des menus, et il resterait une fois la tâche faite) |
| Doublons | avertir et créer, sur la note d'attente seulement | une relance reste possible ; une seule note à lire |
| Identifiant | jeton de conversation Gmail, `p…` du message Slack, sinon URL complète de la page (suggestion de Damien) | `fe`/`fes` marchent sur tout onglet ; pour Gmail, l'URL dépend du compte `u/N`, pas le jeton. Correspondance exacte (clé suivie de `) ? & #` ou d'une espace) ; la recherche NotePlan accepte une URL complète (vérifié avec `? & = #`) |

**Après les premiers essais** (même jour) :

| Sujet | Choix | Pourquoi |
|---|---|---|
| `fe`/`fs`, `fes`/`fss` | fusionnés en `fe` et `fes`, qui regardent l'onglet actif (idée de Damien) | deux keywords par canal, difficiles à retenir ; un onglet Slack sans message survolé est suivi comme une page |
| Doublon | dialogue Créer quand même / Annuler au lieu d'une phrase dans la notification | la notification passait inaperçue ; puisqu'il faut cliquer, autant pouvoir annuler |
| Accès à la note | `feg` et Hyper+`A` (« attente » ; Hyper+`W` est WhatsApp), dans Follow | c'est Follow qui connaît le titre de la note (sa configuration) |
| ⌥⇧T | supprimé après usage | doublon de `fe <action>` (action du jour, avec un vrai verbe au lieu de « Suivre »), et jamais retenu |
| Statut dans Alfred | abandonné, `fes` reste une recherche NotePlan | lister les résultats dans Alfred demanderait de lire toutes les notes du jour (28 s en AppleScript) ou un accès aux fichiers de NotePlan |
| Doublons dans les notes du jour | abandonné | même coût ; après la migration, les tâches en attente sont toutes dans la note d'attente |
| Ordre d'ajout | fin de la note du jour (journal), tête de la note d'attente (les plus récentes visibles) | l'ordre utile, par échéance, demanderait de réécrire la note ; NotePlan montre de toute façon chaque tâche le jour de son échéance |

**Copie du lien (04/11/2026)** : ⌥⌘, ne copiait que le lien d'un message
Slack, alors qu'un lien de mail passait par `::mp` (Paste). Une seule action
`copy` (keyword `fec` et ⌥⌘,, choix de Damien : les deux pour commencer)
copie désormais le lien de l'onglet actif avec la même détection que `fe` —
message Slack survolé, conversation Gmail précédée de son auteur comme dans
une tâche, sinon la page —, sans plus activer NotePlan : le lien peut se
coller ailleurs, et Hyper+`N` active NotePlan.

**`::mp` rejoint Follow (04/11/2026)** : `::mp` (Paste) collait le lien avec les
destinataires que l'ancienne extension Wavebox ajoutait au titre — extension
retirée depuis longtemps, ce code ne servait plus. Pour coller exactement ce que
copie `fec` (auteur d'un mail, message Slack survolé), il lui faut la table
d'alias de Follow ; deux workflows Alfred ne partagent pas leur configuration,
d'où le déplacement du snippet `::mp` dans Follow (commande `link`, collage par
Alfred). `::wb`, doublon inutilisé, est supprimé. Paste ne garde que les dates
et n'a plus de configuration ; le nom « Follow » reste (choix de Damien).
Limite : `::mp` se tape dans une autre fenêtre, Slack a donc perdu le survol et
le lien collé est celui de la page ; pour un message, `⌥⌘,` dans Slack puis
`Cmd+V`.

**Tri par échéance (09/11/2026)** : l'ajout en tête mélangeait les nouvelles
tâches aux anciennes. Choix de Damien : échéances décroissantes (les plus
anciennes en bas, logique avec des ajouts en haut), `fe` place la tâche à sa
place en réécrivant la note (`writeNote`, la note est déjà lue pour les
doublons) et `fet` retrie à la demande ; tâches cochées ou annulées du bloc
triées avec les autres ; une tâche emporte les lignes qui la suivent. À
échéance égale, la plus récemment créée d'abord ; sans échéance, en bas. Seul
le bloc sous le titre bouge. Vérifié sur une copie de la note réelle (mêmes
lignes, archives et sous-lignes intactes) et sur une note jetable ; note
sauvegardée avant la première réécriture. `prependUrl` n'a plus d'usage.

**Pastilles d'échéance (09/11/2026)** : pour repérer d'un coup d'œil les
tâches qui pressent, chaque tâche ouverte du bloc trié reçoit une pastille
après sa date de création (`- [ ] !!! 28/10/2026: 🔴 Suivre …`) : 🟡 échéance
d'aujourd'hui à J+7, 🟠 en retard de 1 à 7 jours, 🔴 au-delà, rien plus loin ;
en jours calendaires. Un emoji plutôt qu'un style de thème NotePlan : marche
avec tout thème, sur mobile, sans réglage. Placée après la date de création
pour garder la priorité `!!!` et les styles de thème qui attendent
`!!! jj/mm/aaaa:` derrière la case. Recalculée à chaque `fe` en attente et
`feg` ; retirée d'une tâche cochée ou annulée. Colorer impose de réécrire la
note : `feg` trie donc aussi, et `fet` disparaît (même effet). NotePlan fermé,
`feg` l'ouvre par URL sans rien mettre à jour (jamais de lancement direct).
Après essai, toute tâche ouverte a sa pastille : 🔵 au-delà de J+7 (bleu
plutôt que vert, qui se lirait « fait »), ⚪ sans échéance — une tâche que
NotePlan ne remontera dans aucune note du jour, à planifier.

**Résolution (10/11/2026)** : `fer` (*resolve* : les mots-clés suivent
l'anglais de `fe`, *follow email* — `c` *copy*, `s` *search*, `g` *go*) clôt un
suivi depuis le mail. Choix de Damien : toutes les tâches ouvertes qui citent
le message sont résolues (doublons compris), cochées `@done(…)` au format de
NotePlan et déplacées en tête de `## Terminé`, comme il le faisait à la main ;
sans tâche, un dialogue propose d'en créer une déjà résolue, pour la
traçabilité. Le mail est ensuite archivé : clic simulé (mousedown, mouseup,
click) sur le bouton Archiver visible (`act="7"`), repéré sans clic sur une
conversation ouverte. Les tâches d'action, dans les notes du jour, sont aussi
résolues : `readNote`/`writeNote` acceptent une note du jour par son titre
`AAAAMMJJ` (Damien l'avait déjà fait ; vérifié par une note jetable au
31/12/2099). Sans savoir à quelle date l'action a été programmée, `fer` lit
toutes les notes de J-60 à J+30 : 18 ms par note, 1,6 s en tout ; une année
entière en prendrait 7. Cochées sur place : une note du jour n'a pas de section
Terminé. Damien n'archive pas un mail sans libellé (il ne se retrouverait plus
que par recherche) : `fer` lit les pastilles de libellés à côté du sujet
(`h2.hP` puis `.hN`, nom dans `data-name`) et ignore les libellés système
(liste anglais/français : boîte de réception, brouillons, envoyés, suivis, en
attente, corbeille, catégories…) ; un nom de cette liste compte quand même
s'il a un lien `#label/<nom>` dans la barre latérale (un libellé perso nommé
« En attente », par exemple). Sans libellé à soi, pas d'archivage, et la
notification le dit.

**Note de suivi unique (10/11/2026)** : la note d'attente devient « Suivi » et
reçoit tous les `fe`, pas seulement les « Suivre ». Choix de Damien : deux
sections triées et colorées, `## À faire` (actions, ce qui dépend de lui) puis
`## En attente` (de retour), puis `## Terminé` et `## Annulé` intactes ; une
tâche tapée à la main dans une note du jour y reste, seul ce que `fe` crée
depuis un onglet (mail, Slack, page) va dans « Suivi ». Gains : un seul
endroit trié, `fer` ne lit plus qu'une note (fin du parcours J-60..J+30 et de
ses réglages), doublons détectés pour toutes les tâches. Une tâche planifiée
`>date` reste visible dans la note du jour de son échéance. Risque assumé :
`writeNote` réécrit toute la note, mais Damien la modifie rarement sur mobile
et NotePlan résout les conflits iCloud. Le tri porte sur des sections nommées
(`sortFollow`) ; une section triée absente est recréée, et une ancienne note
sans sections voit son bloc de tête rangé sous `## En attente`. La variable
`gca_conf_waiting_note` garde son nom (défaut `Suivi`) ; la commande
`waiting-open` devient `open`. Migration : note renommée par NotePlan (liens
`[[…]]` mis à jour), puis les tâches d'action ouvertes avec lien des notes du
jour déplacées vers `## À faire`, avec `>date` = leur note du jour ; essai à
blanc vérifié (aucune ligne perdue ni dupliquée), relecture avant écriture
contre les sauvegardes, résultat identique à l'aperçu. Erreur de périmètre :
le critère « tâche ouverte avec un lien » a aussi pris 59 tâches récurrentes
insérées chaque mois par un modèle NotePlan (auto-insert, pointages et
fichiers à mettre à jour, dont d'anciennes versions du modèle repérées comme
lignes identiques répétées d'un mois à l'autre). Elles ont été rendues à leurs
11 notes du jour, à leur place d'origine, à partir des sauvegardes ; restent
72 vraies tâches `fe` migrées. Leçon : une tâche qui revient à l'identique
chaque mois vient d'un modèle et doit rester dans sa note du jour. Archivage de `## Terminé` : plus
tard.

**Pastilles des tâches archivées (17/11/2026)** : une tâche cochée ou annulée
puis archivée par NotePlan (`## Terminé`, `## Annulé`) avant le rangement
suivant gardait sa pastille à vie, ces sections n'étant jamais touchées. Chaque
rangement retire désormais la pastille de toute tâche cochée ou annulée de la
note ; le reste de ces sections, et les tâches ouvertes hors sections triées,
ne bougent toujours pas.

**Tranches d'échéance et récapitulatif (19/11/2026)** : à l'usage, la note était
trop dense (plus de 100 tâches ouvertes à la suite). Choix de Damien :

| Sujet | Choix | Pourquoi |
|---|---|---|
| Découpage | sous-sections `###` par tranche d'échéance dans `## À faire` et `## En attente` : 🔴 retard > 7 j, 🟠 retard ≤ 7 j, 🟣 aujourd'hui, 🟡 7 prochains jours, 🔵 plus tard, ⚪ sans échéance ; tranches vides omises | les tranches suivent les pastilles, « aujourd'hui » à part |
| Pastille du jour | 🟣, le jaune restant à J+1..J+7 | une couleur à part pour ce qui est à faire aujourd'hui. Écartés : 🟢 (couleur du terminé), 📌 (pas une pastille) ; pas de turquoise parmi les ronds emoji |
| Titres | uniques, la section rappelée (`### 🔴 À faire · retard > 7 j`) | un lien NotePlan vers un titre en double mène toujours au premier |
| Ordre | le plus urgent en haut (inverse de l'ancien tri) ; dans une tranche, `!!!` puis `!!` puis `!`, puis l'échéance et la création les plus anciennes | ce qui brûle se voit d'abord ; une `!!!` lointaine reste dans « plus tard » |
| Récapitulatif | sous le titre, après ce qu'on y a mis : un tableau de deux lignes, une par section (la première sert d'en-tête, NotePlan la rend comme l'autre), une cellule par tranche, `🔴 [ 57 ](lien)` vers sa sous-section (`noteplan://…openNote?noteTitle=Suivi%23<titre>`) ; la légende des pastilles collée dessous ; refait à chaque rangement | vue d'ensemble alignée sans défiler. Choisi après deux séries d'essais dans une note de test, voir ci-dessous |
| Tâches finies | une tâche cochée ou annulée dans ces sections part, avec ses sous-lignes, en tête de `## Terminé` ou `## Annulé` (créées si absentes) | comme `fer`, qui ne fait plus que cocher : le rangement les déplace |
| Quand | à chaque `fe`, `fer` et `feg`, comme avant | `fe` rangeait déjà la note : une seule lecture et une seule écriture, le découpage ne coûte rien de plus |

Une section va désormais de son titre au titre suivant de même niveau ou plus
haut, pour que les `###` restent dedans ; les anciennes sous-sections de
tranche sont retirées puis refaites, chacune précédée d'une ligne vide (sauf
juste sous le titre de section), et une ligne vide sépare le titre de la note
du récapitulatif ; une sous-section à soi ailleurs ne bouge pas.

Essais du récapitulatif, dans une note de test et d'après les captures de
Damien. Premier tableau (une ligne par tranche, une colonne par section) :
peu lisible, Damien affichant le markdown brut (thème choisi pour que rien ne
bouge au focus) — `[57](↗)`, `**` non rendus. Écartés ensuite : un lien
`[↗]` après le nombre (pire), une URL nue (écrite en entier), des colonnes
alignées par des espaces (décalées en police proportionnelle), un bloc de code
(aligné mais sans liens). Retenu un temps : deux lignes de texte, `**À faire**
(71) : 🔴 [ 57 ](…)   🟠 …`, nombres entourés d'espaces pour aérer. Puis le
tableau actuel, comparé à un en-tête de pastilles et à un en-tête vide ;
légende collée au tableau vérifiée : NotePlan ne l'y intègre pas, alors qu'en
GFM une ligne collée sous un tableau en devient une rangée. Sept colonnes
dépassaient la fenêtre (colonne ⚪ coupée) : NotePlan permet de redimensionner
un tableau et l'enregistre dans le markdown, dans la ligne de séparation
(nombre de tirets par colonne, centrage `:-:` perdu) ; elle est donc gardée,
et celle de Damien sert de valeur par défaut (13 tirets pour la première
colonne, 11 pour les autres : ni retour à la ligne, ni défilement). Constat au passage : une note
réécrite par AppleScript pendant que NotePlan l'affiche peut être écrasée par
sa version de l'éditeur. Essai à blanc sur la note réelle : aucune ligne de tâche perdue ni
ajoutée (hors pastilles, titres et récapitulatif), aucune tâche finie restée dans les
sections rangées, second rangement sans effet.

**Échéance `>>today` dans fe (17/12/2026)** : `fe 0` donnait une échéance au
jour même, qui passe en retard le lendemain ; rien ne créait une tâche en
`>>today`, l'échéance de NotePlan qui remonte chaque jour jusqu'à la
fermeture. `fe today …` la donne désormais (choix validé : le mot de
NotePlan, sans raccourci), pour une nouvelle tâche comme pour une tâche déjà
suivie. Bug corrigé au passage : compléter une tâche en `>>today` laissait le
premier `>` (`>>2026-12-18`) ; c'est maintenant toute la dernière échéance de
la ligne qui est remplacée. `noteplan.scheduled`, devenu inutile, est retiré.

**Auteur : le dernier correspondant (16/12/2026)** : l'auteur d'une tâche
était le premier expéditeur de la conversation, donc toi sur un mail que tu
avais commencé, d'où des tags à ton propre nom. C'est désormais le dernier
expéditeur qui n'est pas toi ; si personne d'autre n'a écrit, ton premier
destinataire (choix validé : c'est celui dont une tâche « Suivre » attend le
retour). Tu es reconnu par l'adresse du compte, lue dans le titre de l'onglet
Gmail, présente dans toute conversation : elle sert de référence, les
correspondants se lisant dans les en-têtes des messages. Tes alias (plusieurs
adresses, plusieurs domaines) sont listés dans la nouvelle variable
`gca_conf_gmail_me`, remplie dans la config Alfred hors dépôt (choix validé,
plutôt que de reconnaître ton nom affiché : il exigerait un message de
l'adresse du compte dans la conversation et prendrait un homonyme pour toi).
Sans aucune adresse connue, l'ancienne règle s'applique. Destinataires : ceux
du dernier message déplié, le plus récent. Essai sur une conversation réelle à trois
expéditeurs, toi en dernier : le deuxième est retenu, là où l'ancienne règle
prenait le premier ; sur un mail reçu, son expéditeur ; avec la config,
la nouvelle tâche ne porte plus ton tag. Le cas « que toi » n'est couvert que
par les tests.

**Date d'échéance dans fe (16/12/2026)** : `fe 8` pouvait tomber un jour
férié, Noël par exemple, que le calcul des jours ouvrés ne connaît pas. `fe`
accepte désormais une date à la place du nombre de jours, pour une nouvelle
tâche comme pour en compléter une.

| Sujet | Choix | Pourquoi |
|---|---|---|
| Année absente | prochaine occurrence, aujourd'hui compris | `fe 16/12` le 16/12 vise aujourd'hui, pas dans un an |
| Formats | `j/m`, `jj/mm`, année en option (`aa` ou `aaaa`), toujours avec `/` | comme les dates de la note ; l'année permet de viser loin ou dans le passé |
| Week-end | date gardée, signalée dans la notification et le dialogue Compléter | elle a été saisie exprès, mais une erreur de jour reste visible |

Une date impossible (`31/2`, `29/2/2027`) arrête `fe` avant toute lecture ou
écriture de la note ; `29/2` sans année vise la prochaine année bissextile.
Une date collée à du texte (`3/4voir`) n'en est pas une, comme avant. Le
`--dry-run` affiche maintenant le message de `fe`, avertissement compris.

**Reclassement par verbe (23/11/2026)** : la section d'une tâche n'était
choisie qu'à sa création par `fe` (« Suivre … » en `En attente`, le reste en
`À faire`). Une tâche renommée à la main restait donc dans la mauvaise
section. Désormais, chaque rangement (`fe`, `fex`, `fe-`, `feg`) remet les
tâches ouvertes à leur place selon cette règle, avec leurs sous-lignes.

| Sujet | Choix | Pourquoi |
|---|---|---|
| Règle | stricte, dans les deux sens, sans exception | simple et prévisible, pas de marqueur à retenir |
| Échéance | inchangée | elle a pu être réglée à la main |

Le verbe reste celui de la configuration (`Suivre` par défaut). La lib ne
reclasse que si on le lui passe, ce qui laisse les autres tests indépendants
du verbe. `fe` sur une tâche existante reclasse avant de choisir le délai :
une tâche renommée « Répondre … » prend celui d'`À faire`. Essai à blanc
sur la note réelle : 2 tâches passent d'`En attente` à `À faire`, aucune
ligne de tâche perdue ni ajoutée.

**Échéance `>today` (20/11/2026)** : NotePlan connaît une date spéciale,
`>today`, qui remonte la tâche chaque jour jusqu'à ce qu'elle soit fermée. Le
rangement ne lisait que `>AAAA-MM-JJ` et reléguait ces tâches en « sans
échéance ». Elles vont désormais dans « aujourd'hui » (pastille 🟣), texte
`>today` gardé, et la dernière échéance de la ligne compte toujours, qu'elle
soit une date ou `>today`. `fe` sur une tâche existante remplace `>today` par
la nouvelle échéance, au lieu d'en ajouter une seconde. Essai à blanc sur la
note réelle : la tâche concernée passe dans « 🟣 À faire · aujourd'hui ».

**Archivage de Terminé et Annulé (20/11/2026)** : `## Terminé` dépassait 180
tâches et `## Annulé` 60, les tâches finies d'une ancienne note de suivi y
ayant été rapatriées (ses tâches actives déplacées dans les sections rangées
selon la règle de `fe`, essai à blanc vérifié : aucune ligne perdue,
sous-lignes attachées). Choix de Damien :

| Sujet | Choix | Pourquoi |
|---|---|---|
| Terminé | gardées 7 jours après leur `@done` | la semaine écoulée reste sous la main |
| Annulé | les 10 premières gardées, pas de délai | idée de Damien : une annulation n'est pas datée (ni par NotePlan ni par `fe-`), mais arrive toujours en tête de la section |
| Destination | une note par année, `Suivi — Archives AAAA`, `## mois` le plus récent en tête, terminées et annulées mêlées | notes de taille raisonnable, recherche NotePlan intacte |
| Date d'une annulée | jour d'archivage (mois et année de rangement) | préférée à la dernière date écrite dans la tâche ; les 50 anciennes vont donc toutes en novembre 2026 |
| Dossier | à côté de la note de suivi | création par URL testée, immédiate ; déplaçables ensuite |
| Quand | à chaque `feg` | `feg` range déjà ; `fe`, `fex`, `fe-` n'écrivent toujours qu'une note |

Testé avant de coder : l'événement Apple d'écriture ne crée pas une note
absente (sans erreur), l'URL `addNote` avec `openNote=no` la crée tout de
suite, à la racine des notes, sans l'ouvrir. Les archives sont écrites puis
relues avant la note de suivi ; une tâche déjà présente dans l'archive n'est
pas recopiée, si une écriture de la note de suivi était perdue (éditeur
ouvert). Essai à blanc sur la note réelle : 192 tâches archivées dans cinq
notes (2021 à 2026), 41 terminées et 10 annulées restent, aucune ligne perdue
ni dupliquée.

Premier vrai `feg` : la note s'est affichée en se redessinant sous les yeux.
Le calcul se fait pourtant en mémoire et chaque note est remplacée d'un seul
coup, et la note n'était ouverte qu'après. Mesures sur une note de test au
contenu de Suivi : l'écriture rend la main en 0,1 à 0,4 s, mais NotePlan reste
occupé jusqu'à 1,8 s ensuite (une lecture lancée juste après attend
d'autant), que la note soit affichée ou non ; la création par URL, elle,
n'active pas NotePlan. `writeNote` relit donc désormais la note après
l'avoir écrite : la lecture n'aboutit qu'une fois l'écriture digérée, et la
note s'ouvre ensuite à jour (valable pour `fe`, `fex`, `fe-`, `feg`). Le
premier passage était exceptionnel (192 tâches, cinq notes créées) : ensuite,
chaque `feg` n'archive que les tâches qui viennent de passer les 7 jours.

**Raccourcis mnémotechniques (19/11/2026)** : à l'usage, les mots-clés ne se
retenaient pas — chaque lettre évoquait autre chose à Damien : `fes` « solve »,
`fec` « cancel », `fed` « done », `fer` un mot français, et « resolve » ou
« drop » ne viennent pas en premier. Règle retenue : une lettre qui marche en
français et en anglais, ou un symbole qui reproduit ce que la commande écrit
dans NotePlan (idée de Damien pour `[x]` et `[-]`).

| Action | Avant | Après | Pourquoi |
|---|---|---|---|
| Suivre, compléter | `fe` | `fe` | inchangé |
| Résoudre | `fer` | `fex` | `[x]` |
| Annuler | `fed` | `fe-` | `[-]` (sans Maj en AZERTY) |
| Copier le lien | `fec` | `fel` | *lien* / *link* |
| Déjà suivi ? | `fes` | `fe?` | la question elle-même (Maj+virgule, commande rare) |
| Ouvrir la note | `feg` | `feg` | gardé : *go* est courant en français aussi, bien retenu, et `g` ne se confond avec rien (essayé un temps en `fen`, *note*) |

Bascule directe, sans garder les anciens (choix de Damien). Chaque titre Alfred
commence par son raccourci (`fex · Résoudre — [x]`) pour qu'il rentre à
l'usage. Aucun autre workflow n'utilisait ces mots-clés.

**Historique à la résolution, annulation (19/11/2026)** : sur la lancée du
complément, demande de Damien : `fer <libellé>` ajoute le libellé à
l'historique de la tâche avant de la résoudre, et un équivalent pour annuler.
Choix validés :

| Sujet | Choix | Pourquoi |
|---|---|---|
| Mot-clé d'annulation | `fed` (*drop*) | `fec` est déjà *copy* ; un mot-clé à part plutôt qu'une option de `fer` (`fer x …` serait ambigu avec un libellé) |
| Archivage | comme `fer` (libellé à soi requis) | une tâche abandonnée clôt aussi le mail |
| Aucune tâche | dialogue « Créer annulé » / « Ne rien faire », comme `fer` | traçabilité |
| Plusieurs tâches | toutes fermées, libellé sur la plus récente seulement | comme le complément de `fe` |

Code commun : `addEntry` (entrée datée à la suite de la dernière citation,
après un retour doux) sert à `fe` (`completeFollow`) et à `fer`/`fed`
(`closeFollow`, qui remplace `resolveFollow` et sait cocher ou annuler). Une
tâche annulée ne reçoit pas de `@done`. Une tâche créée déjà fermée s'insère
en fin de « À faire », pour ne pas emporter le texte de tête de la section.
Dans Alfred, `fer` accepte désormais un argument facultatif ; `fed` est une
copie de `fer` (même icône), et les sous-titres de `fe` et `feg` sont à jour.

**Compléter au lieu de doubler (19/11/2026)** : `fe` sur un message déjà
suivi proposait de créer une seconde tâche, ce qui ne servait à rien ; Damien
complète en fait la tâche existante à la main, avec des sous-lignes datées
(`\t> 19/11/2026: relance @x`). Idée de Damien : le dialogue propose
désormais « Compléter » ou « Ne rien faire ». Choix validés :

| Sujet | Choix |
|---|---|
| Sous-ligne | `jj/mm/aaaa: <texte saisi>` (`relance` sans texte) à la suite de la dernière citation `\t> …` de la tâche, après un retour à la ligne doux ; sinon une nouvelle sous-ligne `\t> …` après les existantes |
| Échéance | à N jours ouvrés si saisi ; sinon selon la section de la tâche, qui ne change pas : délai d'attente sous « En attente », aujourd'hui sous « À faire » |
| Priorité | remplacée si saisie, gardée sinon |
| Plusieurs tâches citent le message | la plus récemment créée (`findOpenTask` la renvoie avec sa ligne) |

`completeFollow` modifie la tâche puis range la note ; pas d'échéance sur la
ligne : elle est ajoutée.

Après le premier essai (même jour), Damien a demandé d'empiler les entrées
dans une seule citation, comme il le fait à la main avec Maj+Entrée. Lu dans
sa note : NotePlan écrit ce retour à la ligne doux en U+2028 (LINE
SEPARATOR), pas en retour chariot. Piège JavaScript : `.` dans une regex ne
traverse pas U+2028 ; l'échéance (dernière `>date` de la ligne) est donc
cherchée avec `[\s\S]`, une tâche ayant un retour doux sur sa propre ligne.
Vérifié au passage : une tâche cochée ou annulée part dans Terminé ou Annulé
avec ses sous-lignes (citations, retours doux, sous-tâches).

**Onglet actif masqué (10/11/2026)** : `fe`, `fec`, `fer`… ne suivaient plus
que des mails, pendant une visio. La vignette flottante de Meet (incrustation
en bas à droite) est, pour AppleScript, une fenêtre Wavebox à un onglet
`about:blank`, toujours au premier plan ; le repli prévu pour ce cas sautait
directement au premier onglet Gmail. Désormais, l'onglet actif est celui de la
première fenêtre non vide dans l'ordre d'empilement, et Gmail n'est qu'un
dernier recours.

**Deux NotePlan (06/11/2026)** : `fe` en attente ne faisait plus rien. L'app
Claude lance désormais le binaire de NotePlan en serveur MCP (`NotePlan
mcp-server`), que macOS enregistre comme une seconde app « NotePlan » ;
`tell application "NotePlan"` visait cette instance : erreur -600, ou plantage
d'osascript via NSAppleScript. `readNote` envoie maintenant l'événement Apple
directement au pid de l'instance principale (celle lancée sans `mcp-server`).
Pas de lancement automatique : NotePlan refuse une seconde instance (essai
malheureux, deux instances en trop lancées puis fermées). Les URL
`noteplan://` arrivent bien à l'instance principale. Au passage : l'auteur
d'un mail ouvert depuis un libellé imbriqué (`#label/A%2FB/<jeton>`) n'était
pas détecté, le test de conversation ouverte n'acceptant qu'un niveau.

**Migration (03/11/2026)** : les tâches « Suivre » encore ouvertes des notes du
jour ont été déplacées une fois pour toutes vers la note d'attente, par un
script ponctuel (hors dépôt, archivé avec la sauvegarde des notes) :
aperçu validé par Damien, puis ajout en fin de note d'attente (échéance la
plus récente d'abord ; échéance = `>date` de la ligne, sinon date de la note
du jour), puis retrait des notes du jour. Résultat : 115 tâches déplacées,
5 relances retirées (pour un même mail, on garde l'échéance la plus récente,
puis la création la plus récente), 1 tâche laissée en place (« Suivre » pas
en tête), 66 notes du jour modifiées, toutes les autres inchangées (vérifié
par un nouveau scan). Ordre retenu pour ne rien perdre : vérifier toutes les
notes, écrire la note d'attente, puis seulement retirer les lignes.

Piège rencontré : `osascript -e '…' <arguments>` prend pour une option un
argument qui commence par « - » (une note dont la première ligne est une
tâche) — passer en premier un argument qui n'en commence pas.

**URL scheme ou AppleScript** : toutes les écritures et la recherche passent
par l'URL scheme, comme la note du jour (choix de Damien : la simplicité).
AppleScript ne sert qu'à **lire** la note d'attente, ce qu'une URL ne sait pas
faire : savoir si elle existe et y chercher un doublon, en une seule lecture.

**Constats NotePlan (3.22)** :
- `addText?noteTitle=…` sur une note absente ne fait rien, sans erreur : la
  note d'attente est créée avec la tâche par `addNote?noteTitle=…&text=…`.
  `mode=prepend` insère sous le titre.
- Un `addText` lancé une seconde après la création d'une note peut se perdre
  (indexation) ; sans conséquence ici, deux ajouts étant espacés.
- Le dictionnaire AppleScript (`readNote`, `insertContent`, `findNotes`…)
  fonctionne depuis `osascript -e`, mais JXA répond « message
  incompréhensible » (-1708) : `lib/noteplan.js` passe par `NSAppleScript`.
- `findNotes` ignore les notes du jour : inutilisable pour un statut complet,
  d'où la recherche de l'app (`search?text=…`).

## Auteur des conversations Gmail (29/09/2026)

`fe` et `⌥⇧T` écrivent l'auteur de la conversation dans la tâche :
`- [ ] jj/mm/aaaa: Suivre @auteur [@: sujet](url)`. Il remplace les
destinataires `<|@xy @zz|>` que l'extension Wavebox « mail.google.com sender in
title » ajoutait au titre : l'extension demandait un service worker et une
table maintenue à part, et se déclenchait de façon peu fiable. Désormais le
script lit la page au moment de l'action (injection JS).

- **Auteur** = premier expéditeur : chaque message, replié ou déplié, porte un
  `span.gD` avec les attributs `email` et `name`, dans l'ordre chronologique.
- **Alias** : table `adresse = @alias` dans la configuration Alfred de Follow
  (`gca_conf_gmail_aliases`, stockée dans le `prefs.plist` local, hors dépôt),
  reprise de l'extension. Expéditeur inconnu : `@prénom_nom` en minuscules,
  sans accents (choix : homogène avec les alias existants).
- Le marqueur `<|…|>` reste retiré des sujets tant que l'extension est installée
  (code retiré le 04/11/2026, l'extension n'étant plus installée).

## Publication (28/09/2026)

Avant d'ouvrir le dépôt au public : exemples réels remplacés par des données
fictives (personnes, messages, identifiants Slack, libellés Gmail), adresse du
compte Gmail et nom de l'espace Slack sortis du code vers la configuration
Alfred (`gca_conf_gmail_account`, `gca_conf_slack_workspace`), suffixe Gmail
des titres retiré de façon générique, workflow Gmail Searches (liste de
recherches personnelles) gardé hors du dépôt, sauvegardes sorties du dépôt, et
historique git repris à zéro — l'historique complet reste archivé en privé.

## Grille et icônes (28/09/2026)

Objets recalés sur la grille Alfred (positions héritées du canevas de l'ancien
workflow Gmail, jusqu'à y=1790). Nouvelles icônes générées par
`tools/icons.py` : Follow = Slack + Wavebox → NotePlan ; `fs` garde Slack →
NotePlan et `fe` passe à Wavebox → NotePlan (icônes d'objets, appliquées aussi
aux hotkeys `⌥⌘,` et `⌥⇧T`) ; Paste = un
presse-papier avec un lien et une date, puisqu'il colle n'importe où ; Wavebox
Tabs = Wavebox et la rangée des services qu'il active (Gmail, Slack,
WhatsApp, Agenda, NotePlan). Les favicons du cache Wavebox (32 px) étant trop
petits, les services sont redessinés en SVG.

## Origine : Slack Get Link (2607-slack-get-link)


### Le besoin

Capturer **sans souris** l'URL d'un message Slack chargé dans le navigateur
(pas l'app Slack), la copier, et la coller dans l'app de prise de notes —
le tout via une hotkey Alfred.

### Choix techniques (validés en mode plan, 03/07/2026)

| Décision | Choix | Pourquoi |
|---|---|---|
| Navigateur | Wavebox | C'est là que Slack tourne ; Chromium → injection JS via AppleScript (`execute javascript`, vérifié dans son `scripting.sdef`) |
| Message ciblé | Survolé à la souris (`:hover`), repli sur la sélection clavier (`document.activeElement`) | Correspond à l'usage réel ; le permalien est lu sur le lien du timestamp du message (inclut `thread_ts` dans les fils) |
| Destination | NotePlan, collage au curseur | Activation de l'app + `Cmd+V` simulé via System Events |
| Langage | JXA pur (JavaScript for Automation) | Seul langage parlant nativement au navigateur et à NotePlan ; zéro compilation, zéro dépendance |
| Installation | Bundle `.alfredworkflow` généré (`build.sh`) | Le workflow appelle `slack-get-link.js` par chemin absolu → modifier le script ne demande jamais de réinstaller (bundle abandonné en 09/2026 : les plist restent dans Alfred) |
| Icône | Glyphe Slack (SVG dessiné) + icône NotePlan (extraite localement de l'app via `iconutil`), composés par `rsvg-convert` | Aucun téléchargement ; source dans `icon.svg` |

Prérequis one-time : Wavebox → View › Developer › **Allow JavaScript from
Apple Events** ; Alfred autorisé dans Automation + Accessibilité.

### Évolutions du libellé

1. `[Slack — @auteur dans #canal](url)` — version initiale.
2. Ajout du **début du message** (60 caractères max) : `Slack - @auteur - #canal - début…`
3. **Initiales** pour les noms de personnes : `@Alice Martin` → `@AM`.
   Règle : seuls les composants multi-mots sont réduits (un canal `#dev-web`
   ou un bot `@GitHub` restent intacts) ; chaque élément d'une liste séparée
   par des virgules est traité individuellement.
4. Personnalisations de Damien : préfixe `#️⃣`, format `#DM-X` pour les DM 1-1.
5. Groupes compactés `#CD,DL,ER,FN` (sans espaces), suppression du mot
   « Slack », emoji accolé à l'auteur. Format final :
   `[#️⃣ @AM - #CD,DL,ER,FN - Pour info, le point de demain est décalé à 14 h, je…](url)`

Robustesse markdown : crochets supprimés des libellés (pas d'échappement,
rendu variable selon les parseurs), sauts de ligne aplatis, troncature en
points de code (ne coupe jamais un emoji en deux), repli sur l'URL brute si
tous les segments sont vides.

### Modes d'invocation (28/09/2026)

Le collage automatique au curseur (`Cmd+V` simulé) produisait trop de liens
collés au mauvais endroit. Remplacé par deux modes :

- **Hotkey `⌥⌘,`** (mode par défaut, sans argument) : copie le lien et active
  NotePlan, **sans coller** — `Cmd+V` manuel. Plus besoin du droit
  Accessibilité.
- **Keyword `fs N`** (« Follow Slack », `--today N` ; nommé `::stn` jusqu'au
  28/09/2026, renommé par cohérence avec `fe N`) : ajoute `- [ ] jj/mm/aaaa: suivre <lien>`
  dans la note du jour situé N jours ouvrés plus tard, via
  `noteplan://x-callback-url/addText?noteDate=AAAAMMJJ&openNote=yes`. Modèle
  repris du workflow Gmail « fe » : la date écrite dans la ligne est celle de
  **création** (aujourd'hui), la note cible est J+N.

Différences volontaires avec le workflow Gmail : jours ouvrés comptés par une
boucle simple (N = 0 → aujourd'hui même un week-end), dates formatées en heure
locale (le `toJSON()` du workflow Gmail est en UTC et décale d'un jour entre
minuit et 2 h). Option `--dry-run` pour tester sans effet de bord.

### Bugs rencontrés et leçons

#### `#UCSBRO` depuis la vue Unreads (18/08/2026)

Dans les vues agrégées (Unreads, Threads…), `[data-qa="channel_name"]` est le
bandeau de la **vue** — texte « UnreadsAll conversations Sorted by recommended
order » — que la réduction en initiales transformait en `UCSBRO` constant.
Marqueur fiable d'une vue agrégée : l'URL n'a pas d'id de conversation
(`/client/T…` sans `/C|D|G…`). Correctif : y chercher l'en-tête de groupe qui
précède le message dans la liste virtuelle.

#### `#CD, DL, 2O` dans les groupes privés >2 personnes (18/08/2026)

Slack tronque l'en-tête des groupes (« Chloé Durand, David Leroy,
2 others »). La liste complète des membres vit à trois endroits : l'entrée de
la **sidebar**, le `document.title`, et l'`aria-label` du bouton d'en-tête.
Correctif (source prioritaire pour les groupes) : l'entrée sidebar
`[data-qa-channel-sidebar-channel-id="<id du permalien>"]`, qui donne aussi le
**type réel** via `data-qa-channel-sidebar-channel-type` (`im`/`mpim`/
`channel`) — précieux car les DM de groupe modernes ont un id en `C…` et
étaient typés à tort comme des canaux.

#### Leçons DOM Slack

- Privilégier les attributs `data-qa` (stables) aux classes CSS.
- Le lien du timestamp d'un message EST son permalien complet.
- Les sélecteurs à risque sont regroupés en tête de `PAYLOAD` dans
  `lib/sources/slack.js` (ex-`_PAYLOAD` de `slack-get-link.js`) — seul
  endroit à ajuster si Slack change son markup.
- Pour re-diagnostiquer : `tools/probe-dom.js`, sonde « patiente » qui attend
  jusqu'à 30 s qu'un message soit survolé puis dump le DOM en JSON.
  À lancer depuis un Terminal :
  `osascript -l JavaScript tools/probe-dom.js > probe-out.json`

#### Leçons macOS/TCC

- Chaque app cliente (Alfred, Terminal, Claude…) a SES propres autorisations
  Automation vers Wavebox/System Events/NotePlan ; celle d'Alfred est la seule
  nécessaire au workflow.
- Re-cocher une case Automation refusée ne prend effet qu'après redémarrage de
  l'app cliente.
- La notification d'erreur du script indique toujours l'étape en cause
  (injection refusée, aucun message survolé, frappe refusée…) ; le lien est
  copié au presse-papier avant le collage, donc récupérable même si `Cmd+V`
  échoue.
