# Tableau de bord

Le **tableau de bord** lit une année d'un coup d'œil. Il ne modifie jamais les données, et tout membre le voit, lecteurs compris. Les montants sont dans la devise du livre.

## Le lire

- **Colonnes** : les 12 mois, le total de l'année et la valeur par mois (un douzième du total, prévisions comprises).
- **Lignes** : vos natures et soldes, dans l'ordre fixé dans les données de référence. Une nature s'ouvre sur ses groupes, catégories et sous-catégories. Utilisez _Tout déplier_ et _Tout replier_.
- La cellule d'une catégorie est la somme des écritures du mois (leur [mois du budget](04-journal.md)), rapprochées ou non, et de sa ligne Budget. Les valeurs futures sont affichées autrement que les passées. Le mois en cours est surligné.
- La ligne **Budget** apparaît sous une catégorie dépliée, pour que ses sous-catégories et cette ligne totalisent la catégorie.
- **Arrondir** masque les centimes.
- **Transferts**, au-dessus des soldes, donne ce que les transferts ont fait entrer (positif) ou sortir (négatif) des comptes, par date. Dépliez la ligne pour le détail par compte et sélectionnez une case pour voir ses écritures. La ligne d'ensemble n'est pas nulle quand un transfert est à cheval sur deux mois.
- **Soldes des comptes en fin de mois** additionne les écritures jusqu'à la fin de chaque mois. Les mois futurs sont le solde projeté. Les compensations, sans compte, ne changent aucun solde. Les soldes suivent les dates : avec des écritures comptées dans un autre mois, la variation d'un mois peut différer de la somme de ses cellules.

## Panneau de détail

Sélectionnez une cellule : le panneau du bas liste les **écritures** correspondantes, en lecture seule. Redimensionnez-le ou masquez-le, et ouvrez le journal depuis là.

## Onglet Budget

Le panneau du bas a deux onglets : **Écritures** et **Budget**. Le second est un graphique, sans chiffres : survolez un mois pour lire les montants. Il est aligné sous les colonnes de mois du tableau et défile avec lui. Le mois de la case sélectionnée est surligné.

- **Ligne montrée** : la ligne sélectionnée. Une catégorie donne son budget ; un groupe, une nature ou un solde additionne leurs catégories. Une sous-catégorie ou une ligne Budget montre sa **catégorie**, puisque le budget se fait par catégorie. Les transferts et les soldes des comptes n'ont pas de budget.
- **Par mois** : deux barres par mois, le **budget** (la grille plus les montants prévus des écritures) et le **réel**, les écritures **rapprochées** seulement, comme _Réalisé_ de la page [Budget](06-budget.md).
- **Cumulé** : deux courbes de total cumulé. Le budget va de janvier à décembre. Le réel s'arrête au dernier mois passé et se prolonge en pointillé avec le budget des mois restants ; le mois en cours compte pour le plus grand des deux, pour qu'un dépassement déjà constaté ne soit pas effacé.

Les montants se lisent comme dans le tableau. Le choix de l'onglet et de la vue est conservé.

## Exporter vers Excel

Le bouton **Excel** enregistre l'année affichée dans un classeur de deux feuilles.

- La première reprend le tableau, repliée comme à l'écran : les boutons du plan, à gauche, déplient les lignes. Les totaux, les groupes et les soldes calculés sont des formules : changez le montant d'une sous-catégorie ou d'une ligne Budget et ils suivent. Les transferts d'ensemble et le total des comptes aussi. Les soldes des comptes restent des valeurs.
- La seconde, **Données**, liste un montant par sous-catégorie (ou ligne Budget) et par mois, avec sa nature, ses groupes et sa catégorie, pour un tableau croisé dynamique. Les transferts n'y sont pas.

Les montants sont exacts : _Arrondir_ ne change que leur affichage.

## Évolution

La page **Évolution** reprend les lignes du tableau de bord avec une colonne par année, de la première à la dernière année qui a des écritures ou un budget.

- **Depuis** choisit la première année affichée et cache les précédentes. Le choix est conservé. Les soldes comptent toujours les années cachées.
- Chaque colonne est le total de l'année, prévisions et lignes Budget comprises. L'année en cours est surlignée, les années futures sont affichées autrement.
- **Par an / Par mois** : le total de l'année, ou son douzième. Les soldes ne changent pas.
- **Soldes des comptes en fin d'année** reprend le solde de décembre du tableau de bord.
- Le **graphique**, sous le tableau, montre pour chaque année une colonne par nature, empilée par groupe de premier niveau avec la couleur du groupe. Un groupe négatif est dessiné sous zéro. Survolez une colonne pour son détail. Les cases à gauche choisissent les natures montrées dans le graphique ; le tableau les garde toutes, et le choix est conservé.
