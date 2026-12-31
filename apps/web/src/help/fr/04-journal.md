# Journal

Le journal contient une écriture par opération, **passée ou future**, pour le livre ouvert.

## Une écriture

| Champ             | Remarques                                                                                                                     |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Date              | L'année et le mois en sont déduits                                                                                            |
| Compte            | Sa devise est celle de l'écriture                                                                                             |
| Sous-catégorie    | Donne la catégorie, le groupe et la nature                                                                                    |
| Description       | Texte libre                                                                                                                   |
| Montant           | **Signé**, comme sur le relevé : −12,50 pour un paiement                                                                      |
| Taux de change    | Affiché quand le compte n'est pas dans la devise du livre. Conservé à l'enregistrement, donc les totaux passés ne bougent pas |
| Montant d'origine | Facultatif, pour information : ce que vous avez réellement payé dans une autre devise                                         |
| Rapproché         | Pointé avec le relevé bancaire. Une écriture non rapprochée est une **prévision**                                             |

La catégorie décide si un montant est un revenu ou une dépense, jamais son signe.

## Mois du budget

Une écriture compte dans le mois de sa date. Quand elle tombe juste avant ou juste après le mois auquel elle appartient (un salaire versé le 31, un loyer prélevé le 2), cochez **Compter en …** : jusqu'au 15, elle compte dans le mois précédent ; à partir du 16, dans le mois suivant. Le journal l'indique à côté de sa date (« → nov. »).

- Les budgets, le tableau de bord et le choix de la période du journal suivent ce mois.
- Les soldes, la projection et le pointage suivent toujours la date.
- Quand l'import d'un relevé change le mois d'une prévision, la case est cochée toute seule pour qu'elle reste dans son mois.
- Si vous changez la date, la case reste cochée tant que le même mois peut être atteint.

## Saisir vite

- **Nouvelle écriture** ouvre le formulaire. **Partir d'une saisie fréquente** propose les écritures que vous avez saisies vous-même le plus souvent sur les 12 derniers mois (les planifiées sont écartées), datées d'aujourd'hui. Une nouvelle écriture est cochée **Rapproché** : décochez pour saisir une prévision. Cette prévision n'est pas une écriture planifiée : elle consomme la grille du budget (voir [Budget](06-budget.md)).
- La flèche de **Nouvelle écriture** démarre aussi une **ventilation**, un **transfert** ou une **compensation**.
- **Dupliquer** copie une écriture existante.
- **Marquer rapprochées** et **Marquer en prévision** changent le statut d'une écriture depuis la liste.

## Agir sur plusieurs écritures

Filtrez le journal, puis cliquez sur **Sélectionner** (sur téléphone, sous **Filtres**) : toutes les écritures affichées sont cochées. Décochez celles à épargner, puis choisissez **Marquer rapprochées**, **Marquer en prévision**, **Changer la sous-catégorie**, **Labels**, pour en ajouter ou en retirer un (voir [Labels](04-projects.md)) ou **Supprimer**. **Annuler** défait toute l'action d'un coup.

- Seules les écritures chargées sont concernées : sur une longue période, le journal indique combien il en montre.
- **Supprimer** laisse les côtés de transferts et les parts de ventilations : ouvrez-les pour supprimer l'ensemble.
- **Changer la sous-catégorie** touche aussi les parts de ventilations, sauf vers une sous-catégorie de transfert, mais pas les transferts.
- Marquer une part d'une ventilation marque la ventilation entière.
- Les compensations et les lignes Budget ne se cochent pas.

## Ventilations

Une **ventilation** compte un seul mouvement bancaire dans plusieurs sous-catégories. Exemple : un gestionnaire verse 850 de loyer net, que vous enregistrez en 1000 de loyer brut et −150 de frais de gestion. **Nouvelle écriture ▾ › Nouvelle ventilation**, le compte, le **montant bancaire** (850) et une ligne par part.

- Une des parts est le **solde** : son montant est celui de la banque moins les autres parts, il se calcule seul. Choisissez-la avec le bouton rond.
- Chaque part est une écriture ordinaire, marquée **⑂** avec le montant bancaire. La date, le compte et l'état rapproché sont ceux de toute la ventilation. Ouvrez une des parts pour modifier, ajouter ou retirer des parts, dupliquer ou supprimer toute la ventilation.
- **Ventiler** (dans le formulaire d'une écriture ordinaire) fait d'une écriture existante, importée par exemple, le solde d'une ventilation : son montant bancaire ne change pas, et la ligne du relevé lui reste liée.
- Une ventilation ne change ni les totaux ni les soldes : chaque part compte dans sa catégorie, et le compte bouge du montant bancaire.
- Les sous-catégories d'une catégorie de transfert ne sont pas proposées. Pour un emprunt, ventilez le capital et les intérêts en deux sous-catégories.
- Planifiez-les avec l'[Échéancier](06-budget.md) du budget. À l'import d'un relevé, une ligne est rapprochée de la ventilation prévue et le solde prend l'écart (voir [Relevés](08-bank-statements.md)).

## Compensations

Une **compensation** compte un montant dans deux sous-catégories sans que de l'argent bouge. Exemple, dans un livre commun : un membre paie 50 d'alimentation avec son compte personnel. **Nouvelle écriture ▾ › Nouvelle compensation**, le compte, 50, avec _Contribution_ en + et _Alimentation_ en −.

- Elle apparaît en deux lignes, marquées **±**, sur un compte dans la devise du livre, sans rien à pointer. Choisissez le compte de l'opération qu'elle accompagne : elle s'affiche à côté.
- Ouvrez l'une des lignes pour modifier, dupliquer ou supprimer toute la compensation.
- Le montant est positif, dans la devise du livre. Pour un remboursement, inversez les deux sous-catégories.
- Les deux lignes comptent dans les totaux et le tableau de bord, et consomment le budget de leurs catégories. Elles s'annulent : le solde du compte ne bouge pas.
- Les sous-catégories d'une catégorie de transfert ne sont pas proposées.
- Rien n'est lié entre les livres : dans le sien, le membre saisit son écriture bancaire ordinaire.

## Retrouver

Le journal montre **un compte à la fois**. Choisissez-le dans la liste en haut, qui donne le solde rapproché de chaque compte ; le journal retient ce choix pour chaque livre. Une pastille orange compte les prévisions passées d'un compte.

Chaque écriture affiche le **solde** du compte une fois elle comptée, prévisions comprises, comme sur un relevé. Les filtres masquent des écritures mais ne changent pas ce solde.

Le journal s'ouvre sur deux mois : jusqu'au 15, le mois précédent et le mois en cours ; à partir du 16, le mois en cours et le suivant. Filtrez par période (année, mois), catégorie, sous-catégorie, statut et recherche texte. **Filtres** ouvre les choix de catégorie et de statut ; le statut **Compensations** ne montre que les compensations. L'en-tête affiche les revenus, dépenses et le net de ce qui est affiché. Une ligne marque **aujourd'hui** entre les écritures passées et futures.

## Prévisions et rapprochement

Saisissez ce que vous savez à venir (loyer, facture) en prévision. Quand la banque le montre, mettez le montant de la banque et cochez **Rapproché**. Les prévisions alimentent la projection de trésorerie.

## Lignes Budget

À la fin de chaque mois budgété dans la grille d'une catégorie, une ligne **Budget** calculée montre ce qui reste attendu, sur le compte du budget (voir [Budget](06-budget.md)). Elle ne se modifie pas ; la rapprocher abandonne le reste. Pour ne voir que les écritures, désactivez **Lignes de budget** dans les filtres.

Un message au-dessus du journal signale les écritures passées non rapprochées du compte affiché, lignes Budget comprises.

## Graphique des comptes

En bas du journal, un graphique montre le solde du compte affiché jour après jour, passé et projeté. Les autres filtres n'agissent pas dessus. Changez son début et sa durée avec ses propres réglages, ou masquez-le.

**Les découverts sont bien visibles** : la partie sous zéro devient rouge, et un message donne, par compte, la période du découvert et son point le plus bas.
