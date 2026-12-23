# Actifs

**Patrimoine** dans le menu réunit quatre onglets : **Patrimoine net** (voir [Patrimoine net](11-net-worth.md)), **Actifs**, **Relevé** et **Emprunts** (voir [Emprunts](09-loans.md)). Un actif est quelque chose que le livre possède et valorise à la main : une assurance-vie, un portefeuille géré, un bien immobilier. Vos comptes restent des comptes bancaires ; un actif sert pour ce qui n'en est pas un.

## Types d'actif

Un **type d'actif** (_Placements_, _Retraite_, _Immobilier_…) est une donnée de référence, dans l'onglet **Types d'actif** des données de référence. Il a un nom par langue et un ordre, qui est celui des types dans le patrimoine net. Sa **fréquence** est le rythme auquel un actif du type doit être valorisé, en mois ; laissez-la vide s'il n'y en a pas.

- Les flèches réordonnent. **Archivez** un type que vous n'utilisez plus : il reste sur les actifs qui l'ont. Un type utilisé par un actif ou un compte ne peut pas être supprimé.
- Un **compte** peut recevoir un type d'actif dans son formulaire. Il reste un compte bancaire, dont le solde est fait de ses écritures ; le type sert au patrimoine net, qui compte son solde sous ce type, pour un livret par exemple.

## Un actif

**Nouvel actif** demande :

- un **nom** par langue et un **type** ;
- ses **sous-catégories du capital** : ce qui entre dans l'actif et en sort, comme l'achat, les travaux, les versements d'une assurance-vie, les retraits, le prix d'une vente, et pour un bien à crédit le capital prêté et le capital remboursé ;
- ses **sous-catégories de revenus et de coûts** : ce qu'il rapporte ou coûte tant qu'il est détenu, comme les loyers, les charges, la taxe foncière, les frais de gestion, les intérêts, l'assurance et les pénalités de ses emprunts ;
- les **emprunts** qui le financent : un actif peut en avoir plusieurs, un emprunt ne finance qu'un actif ;
- en option, pour un actif plus ancien que le journal, une **acquisition** : sa date et son coût total, comptés comme capital investi.

Une sous-catégorie appartient à un seul actif au plus, pour qu'un flux ne soit jamais compté deux fois ; elle dit ce qu'est l'écriture, donc un actif prend les sous-catégories précises (ses loyers, ses versements), pas une catégorie entière. Le **+** à côté de chaque liste crée une sous-catégorie sans quitter le formulaire. Une sous-catégorie d'une nature de virement ne peut pas être choisie : un mouvement entre vos comptes n'est pas un flux d'actif.

**Une vente** est une valorisation à 0 le jour de la vente, puis l'actif est **archivé** : il reste pour les années passées et sort des choix. Un actif ne peut être supprimé que si rien ne s'y réfère (ni valorisation, ni emprunt, ni catégorie partagée).

## Valorisations

Une **valorisation** est la valeur de l'actif à une date, dans la devise du livre, avec une **note** qui dit d'où elle vient (le relevé du gestionnaire, l'estimation d'un agent…). Il y en a une par jour, sans détail d'un portefeuille. Entre deux valorisations, l'actif vaut la dernière.

Sur la page d'un actif, **Ajouter une valorisation** en saisit une à la main ; chacune peut être modifiée ou supprimée. Un petit graphique montre la valeur dans le temps et le capital investi : l'acquisition, puis ce qui sort de vos comptes vers ses sous-catégories du capital et ce qui y revient. Sans acquisition, une première valorisation plus ancienne que tous les flux compte comme capital investi. En dessous, les **flux** sont les écritures de ses sous-catégories ; les prévisions sont marquées.

## Relevé

**Relevé** saisit les valorisations de tous les actifs d'un coup. Choisissez la date (aujourd'hui par défaut) ; chaque ligne montre la dernière valeur avant elle, et reçoit la **nouvelle valeur** et une **note**, enregistrées dès que vous quittez le champ. Vider une valeur supprime la valorisation de ce jour.

Un actif dont la dernière valeur est plus ancienne que la fréquence de son type, ou qui n'en a pas, est signalé **À valoriser**. Le signal apparaît aussi dans la liste.

## Catégories partagées

Certaines catégories concernent plusieurs actifs sans appartenir à l'un : l'impôt sur les revenus fonciers se paie en un seul montant. **Partager une catégorie** liste les actifs qui la partagent et, si vous le voulez, des pourcentages pour une année : ils nomment chaque actif et font 100. Une catégorie est soit celle d'un actif, soit partagée.

Chaque année, la catégorie est répartie entre ses actifs, pour leurs chiffres annuels seulement : ni le journal ni les budgets ne changent. S'il y a des pourcentages pour l'année, ils s'appliquent. Sinon, chaque actif prend une quote-part **proportionnelle à son résultat net** de l'année (ses catégories de revenus et de coûts). Un actif en déficit prend une quote-part négative : il fait baisser l'impôt, ce qui est un gain pour lui. Quand les résultats des actifs ne font pas plus que zéro au total, ceux dont le résultat est positif se partagent la catégorie ; s'il n'y en a aucun, tous à parts égales. L'année en cours est répartie sur ses chiffres à ce jour.

## Les flux d'un actif

**Tout ce qui est compté d'un actif vient du journal**, dans ses sous-catégories. L'échéancier d'un emprunt ne sert qu'à [prévoir ses échéances](09-loans.md) et à connaître le capital restant dû : ses montants ne remplacent jamais ceux du journal. Une sous-catégorie d'emprunt non rattachée à l'actif n'est pas comptée ; sa page le signale.

Donnez donc à chaque actif ses propres sous-catégories. Pour un bien à crédit : le capital remboursé dans les sous-catégories du capital, les intérêts et l'assurance dans les revenus et coûts, chaque emprunt désignant ses sous-catégories.

Ce qui ne passe pas par vos comptes, comme un prêt versé directement au vendeur ou au promoteur, s'enregistre en **compensation** (voir [Journal](04-journal.md)), datée du déblocage : en plus, une sous-catégorie « capital prêté » ; en moins, celle du prix payé, les deux dans les sous-catégories du capital. Un revenu réinvesti dans un placement s'enregistre de même, en plus dans ses revenus et en moins dans son capital. Une **économie d'impôt** aussi : en plus, une sous-catégorie de ses revenus et coûts ; en moins, votre impôt sur le revenu.

L'**acquisition** saisie sur l'actif sert à un bien plus ancien que le journal. Pour un achat que le journal contient, laissez-la vide : ses flux la disent.

## Rendement

La liste des actifs donne le **gain** et le **TRI annuel** de chacun depuis la date affichée, jusqu'à sa dernière valorisation ; la page d'un actif les détaille. Le TRI annuel est un taux par an, quelle que soit la durée de la période.

Pour un actif qui a des **revenus et des coûts** ou un emprunt, ils sont **tout compris** : ils mesurent votre argent, effet de levier de l'emprunt inclus. **Tout compris** compte :

- comme valeurs, la valorisation de l'actif **moins le capital restant dû** de ses emprunts ;
- comme argent investi, son capital, moins les loyers et autres revenus, plus les charges et la quote-part d'impôt.

Les flux ne sont connus que par le journal. Pour un actif plus ancien que lui, le rendement tout compris part de la première valorisation à partir de la fin de l'année qui précède sa première écriture ; saisissez une valeur vers cette date. Avec un très petit apport, le taux peut être très élevé, ou ne pas exister.

**Valeur seule**, proposé pour un actif sans emprunt, laisse de côté les revenus et les coûts : c'est le rendement d'un placement, dont les revenus restent dans la valeur. Il compare des valeurs :

- **Gain** = valeur finale − valeur initiale − capital investi, moins ce qui a été retiré (ses sous-catégories du capital, et l'acquisition).
- **TRI annuel** : le taux de rendement interne de ces montants datés et des deux valeurs, comme le TRI.PAIEMENTS d'un tableur. Un tiret quand il n'y en a pas, par exemple quand tout est perdu. Sur une courte période, le taux annuel extrapole beaucoup.
- Une ligne par année avec une valorisation (de la dernière valeur avant l'année à la dernière de l'année), une **depuis l'origine**, et, à partir de trois valorisations, une entre deux valeurs de votre choix.

L'origine est l'acquisition ; sans elle, une première valorisation plus ancienne que tous les flux ; sinon le premier flux. Pour un actif plus ancien que le journal, donnez donc une **acquisition**, ou une première valorisation datée d'avant son premier flux : sans l'une ni l'autre, ce qu'il valait avant le journal passe pour un gain.

## Rendement locatif, rente ou revente

Pour un actif qui a des sous-catégories de revenus et coûts, sa page a un bloc de plus. Les intérêts, l'assurance et les pénalités de ses emprunts n'y entrent pas : un rendement juge le bien, pas son financement.

**Marquez chaque sous-catégorie** en **Loyer**, **Charge** ou **Impôt**. Une sous-catégorie non marquée n'est pas comptée, et la page le signale. La quote-part d'une catégorie partagée compte comme impôt. Une économie d'impôt se marque **Impôt**, pas Loyer.

Les rendements portent sur la dernière année complète, sur la dernière valorisation et sur le prix d'achat :

- **Brut** : les loyers rapportés à la valeur.
- **Taux de charges** : les charges rapportées aux loyers.
- **Net** : loyers moins charges ; **Net après impôt** : moins l'impôt aussi.

Le tableau du bas compare deux choix :

- **Rente** : la valeur est le revenu net après impôt divisé par votre **taux de rente**.
- **Revente** : au **prix** saisi, ou à la dernière valorisation, moins les frais de vente, l'impôt sur la plus-value, le capital restant dû et la pénalité. **Prix d'achat** donne la lecture prudente, sans plus-value.

Le **TRI depuis l'origine** reprend les flux passés « tout compris » et les termine par ce qui vous resterait aujourd'hui.

Tout se recalcule à la saisie. **Enregistrer** garde le régime, les saisies et les marques sur l'actif ; vos valorisations et vos autres chiffres ne changent pas. La date et le prix d'achat servent à l'impôt et aux rendements seulement : contrairement à l'acquisition, ils ne comptent pas comme capital investi.

### Quand vendre

Sous la comparaison, une ligne par vente à la fin d'une année, dans 1, 5, 10, 15 et 20 ans : le prix, le **flux de l'année** (loyers moins charges, impôt et échéances d'emprunt), l'impôt sur la plus-value, ce qui resterait en poche et le **rendement de la conservation**. Celui-ci compare à une vente aujourd'hui : ce qu'elle vous laisserait est la mise, les flux de chaque année et la vente future sont ce qu'elle rapporte. Le passé ne compte pas. Il est marqué ▲ quand il atteint votre **rendement attendu ailleurs**, ▼ sinon.

- Une sous-catégorie qui a des **écritures prévues** une année civile les prend telles quelles : saisissez des années entières. Sinon, la dernière année complète est prolongée avec l'évolution des loyers et charges ; pour l'année en cours, seul ce qui n'est pas encore saisi compte, dans la limite de la part de l'année qui reste.
- L'**impôt** est celui des écritures prévues, sinon votre pourcentage du revenu net, à défaut celui de la dernière année complète.
- Le **prix** évolue chaque année du pourcentage saisi ; les échéances et le capital restant dû viennent des tableaux des emprunts.

C'est une comparaison sur vos hypothèses, sans tenir compte du risque : elle ne dit pas de vendre.

### Régimes fiscaux

Ils se créent dans les données de référence, onglet **Régimes fiscaux** : les impôts sur la plus-value, chacun avec son taux et ses abattements par année de détention, l'amortissement réintégré, l'impôt sur la distribution pour une société. **Aucun taux n'est fourni** : saisissez les vôtres et vérifiez-les, ils changent avec la loi. La surtaxe sur les grosses plus-values n'est pas calculée.

## Flux par année

Le tableau a une colonne par année et un total. Les montants sont vus de vos comptes : ce qui en sort est négatif. Un clic sur le montant d'une sous-catégorie liste ses écritures sous le tableau.

- **Capital** et **Revenus et coûts** : une ligne par sous-catégorie, puis la quote-part des catégories partagées.
- **Ce qu'il vaut** : la dernière valorisation de l'année et, pour un bien à crédit, le capital restant dû à cette date et la **valeur nette**.
- **D'où vient la variation** : l'**effort d'épargne** (ce que vous avez mis de votre poche, revenus déduits ; négatif quand l'actif rapporte plus qu'il ne prend), les **revenus nets** et la **plus-value**. Les trois font la variation de la valeur nette d'une année sur l'autre. Sans emprunt, la variation de la valeur est le capital investi plus la plus-value, les revenus nets restant sur vos comptes.

La plus-value reste vide pour une année sans valorisation. Elle compte les flux jusqu'à la date de la valorisation : valorisez en fin d'année pour que les chiffres d'une colonne se répondent. Les années sont celles du budget ; celle en cours est à ce jour.
