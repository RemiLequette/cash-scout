# Données de référence

Les données de référence décrivent un livre. Un nouveau livre démarre **vide** : construisez-le au niveau de détail voulu. Un foyer peut découper l'alimentation en boulangerie, boucherie et supermarché, alors qu'un livre personnel garde une seule sous-catégorie.

## Catégories

Les catégories ont trois niveaux : **groupe → catégorie → sous-catégorie**. Les groupes peuvent s'imbriquer sans limite. Le groupe est facultatif : une catégorie **sans groupe** apparaît directement sous sa nature dans le tableau de bord, après les groupes, et dans la zone « Sans groupe » de cet écran. Les groupes ne servent qu'à présenter le tableau de bord ; le budget se fait par catégorie.

- Un clic sur le nom d'un groupe, d'une catégorie ou d'une sous-catégorie l'ouvre en modification. Sous chaque catégorie, le champ **+ Ajouter une sous-catégorie…** crée une sous-catégorie à chaque Entrée.
- Une **catégorie** a une **nature**. Les catégories se suivent dans l'ordre du livre, puis par nom.
- Une **sous-catégorie** est ce que vous choisissez sur une écriture. Elle donne la catégorie, le groupe et la nature.
- Glissez un groupe ou une catégorie par sa poignée **⠿** pour les ordonner, ou utilisez les flèches. Cliquez sur la pastille d'un groupe pour lui donner une couleur dans le tableau de bord. Un groupe sans couleur prend celle de son parent.
- Dans le tableau de bord, la pastille d'un groupe change sa couleur, et un double-clic sur le nom d'un groupe, d'une catégorie ou d'une sous-catégorie l'ouvre ici pour le modifier.
- Un groupe se place seulement dans un autre groupe, jamais dans une catégorie. Dans l'écran de modification d'un groupe, la section **Contenu** liste ses catégories et ses sous-groupes : **Ajouter** en prend un autre (il quitte son ancien groupe), **Retirer** renvoie un sous-groupe au premier niveau, ou une catégorie vers le groupe choisi. Les changements s'appliquent à l'enregistrement.
- Une sous-catégorie peut être **déplacée** vers une autre catégorie. Les écritures existantes suivent.
- **Archivez** ce que vous n'utilisez plus plutôt que de le supprimer. Les éléments archivés restent sur les anciennes écritures et reviennent avec _Afficher les archivés_.
- Un élément encore utilisé ne se supprime pas : le message dit par quoi et combien (sous-catégories, écritures, budgets…).

## Natures et soldes

Une **nature** dit quel genre de flux porte une catégorie : revenu, dépense, épargne, exceptionnel… Elle fixe la section de la catégorie dans le tableau de bord.

- **C'est la catégorie qui décide, pas le signe.** Un impôt prélevé est un revenu négatif ; un remboursement est une dépense positive. Les rapports additionnent les montants signés dans chaque catégorie.

### Le sens d'affichage

Chaque nature a un **affichage** :

- **Inversé**, pour les dépenses : les montants négatifs se lisent en positif.
- **Tel que saisi**, pour les revenus.

Il agit sur le tableau de bord, et sur le budget par un seul point : il dit ce que signifie un montant saisi dans la grille, qui ne porte pas de signe.

| 300 dans la grille        | Nature **inversée** (Dépenses) | Nature **telle que saisie** (Revenus) |
| ------------------------- | ------------------------------ | ------------------------------------- |
| Ce que cela veut dire     | 300 à dépenser                 | 300 à recevoir                        |
| Ligne Budget du journal   | -300                           | +300                                  |
| Solde prévu du compte     | baisse                         | monte                                 |
| Ce qui consomme la grille | les montants négatifs imprévus | les montants positifs imprévus        |

Les écritures et les soldes gardent toujours leur signe. Changer l'affichage d'une nature qui a déjà des budgets inverse donc le sens de leurs grilles.

### Transferts et soldes

- Une nature peut être marquée **Transferts entre comptes** : ses catégories servent aux transferts et restent hors des totaux. Une écriture seule, sans l'autre compte, ne peut pas les utiliser (le journal ne les propose pas) ; un virement vers un compte hors du livre prend une catégorie ordinaire. Les écritures qui les utilisaient déjà restent telles quelles.
- Un **solde** est un sous-total : la somme, telle que saisie, des natures que vous choisissez.

Un nouveau livre démarre avec quatre natures : Revenus, Dépenses, Épargne et Transferts.

## Comptes

- Un compte est un compte en banque : rapproché avec la banque et compris dans la projection de trésorerie. Pour passer un montant d'une catégorie à une autre sans mouvement bancaire, utilisez une [compensation](04-journal.md).
- La **devise** d'un compte ne peut plus être changée une fois créé.
- Le **solde initial** est ce que le solde du compte contient sans que le journal l'explique : ce qui précède la première écriture, et ce qui manque. Il n'est dans aucune catégorie, donc dans aucun total ni budget. Menu du compte, **Solde initial…** : saisissez le solde lu dans votre banque, il est calculé pour que les écritures pointées donnent ce solde, quelle que soit leur date.
- L'**alerte de solde bas** est un montant : le graphique des comptes prévient quand le solde projeté passe en dessous.
- Un compte peut recevoir un **type d'actif**, pour le patrimoine net : voir [Actifs](10-holdings.md).
