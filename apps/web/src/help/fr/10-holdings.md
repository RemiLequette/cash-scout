# Actifs

**Patrimoine** dans le menu réunit quatre onglets : **Patrimoine net** (voir [Patrimoine net](11-net-worth.md)), **Actifs**, **Relevé** et **Emprunts** (voir [Emprunts](09-loans.md)). Un actif est quelque chose que le livre possède et valorise à la main : une assurance-vie, un portefeuille géré, un bien immobilier. Vos comptes restent des comptes bancaires ; un actif sert pour ce qui n'en est pas un.

## Types d'actif

Un **type d'actif** (_Placements_, _Retraite_, _Immobilier_…) est une donnée de référence, dans l'onglet **Types d'actif** des données de référence. Il a un nom par langue et un ordre, qui est celui des types dans le patrimoine net. Sa **fréquence** est le rythme auquel un actif du type doit être valorisé, en mois ; laissez-la vide s'il n'y en a pas.

- Les flèches réordonnent. **Archivez** un type que vous n'utilisez plus : il reste sur les actifs qui l'ont. Un type utilisé par un actif ou un compte ne peut pas être supprimé.
- Un **compte** peut recevoir un type d'actif dans son formulaire. Il reste un compte bancaire, dont le solde est fait de ses écritures ; le type sert au patrimoine net, qui compte son solde sous ce type, pour un livret par exemple.

## Un actif

**Nouvel actif** demande :

- un **nom** par langue et un **type** ;
- ses **catégories du capital** : ce qui entre dans l'actif et en sort, comme l'achat, les travaux, les versements d'une assurance-vie, les retraits, le prix d'une vente ;
- ses **catégories de revenus et de coûts** : ce qu'il rapporte ou coûte tant qu'il est détenu, comme les loyers, les charges, la taxe foncière, les frais de gestion ;
- les **emprunts** qui le financent : un actif peut en avoir plusieurs, un emprunt ne finance qu'un actif ;
- en option, pour un actif plus ancien que le journal, une **acquisition** : sa date et son coût total, comptés comme capital investi.

Une catégorie appartient à un seul actif au plus, pour qu'un flux ne soit jamais compté deux fois. Une catégorie d'une nature de virement ne peut pas être choisie : un mouvement entre vos comptes n'est pas un flux d'actif.

**Une vente** est une valorisation à 0 le jour de la vente, puis l'actif est **archivé** : il reste pour les années passées et sort des choix. Un actif ne peut être supprimé que si rien ne s'y réfère (ni valorisation, ni emprunt, ni catégorie partagée).

## Valorisations

Une **valorisation** est la valeur de l'actif à une date, dans la devise du livre, avec une **note** qui dit d'où elle vient (le relevé du gestionnaire, l'estimation d'un agent…). Il y en a une par jour, sans détail d'un portefeuille. Entre deux valorisations, l'actif vaut la dernière.

Sur la page d'un actif, **Ajouter une valorisation** en saisit une à la main ; chacune peut être modifiée ou supprimée. Un petit graphique montre la valeur dans le temps et le capital investi : l'acquisition, puis ce qui sort de vos comptes vers ses catégories du capital et ce qui y revient. Sans acquisition, une première valorisation plus ancienne que tous les flux compte comme capital investi. En dessous, les **flux** sont les écritures de ses catégories ; les prévisions sont marquées.

## Relevé

**Relevé** saisit les valorisations de tous les actifs d'un coup. Choisissez la date (aujourd'hui par défaut) ; chaque ligne montre la dernière valeur avant elle, et reçoit la **nouvelle valeur** et une **note**, enregistrées dès que vous quittez le champ. Vider une valeur supprime la valorisation de ce jour.

Un actif dont la dernière valeur est plus ancienne que la fréquence de son type, ou qui n'en a pas, est signalé **À valoriser**. Le signal apparaît aussi dans la liste.

## Catégories partagées

Certaines catégories concernent plusieurs actifs sans appartenir à l'un : l'impôt sur les revenus fonciers se paie en un seul montant. **Partager une catégorie** liste les actifs qui la partagent et, si vous le voulez, des pourcentages pour une année : ils nomment chaque actif et font 100. Une catégorie est soit celle d'un actif, soit partagée.

Chaque année, la catégorie est répartie entre ses actifs, pour leurs chiffres annuels seulement : ni le journal ni les budgets ne changent. S'il y a des pourcentages pour l'année, ils s'appliquent. Sinon, chaque actif prend une quote-part **proportionnelle à son résultat net** de l'année (ses catégories de revenus et de coûts, moins les intérêts, l'assurance et les pénalités de ses emprunts). Un actif en déficit prend une quote-part négative : il fait baisser l'impôt, ce qui est un gain pour lui. Quand les résultats des actifs ne font pas plus que zéro au total, ceux dont le résultat est positif se partagent la catégorie ; s'il n'y en a aucun, tous à parts égales. L'année en cours est répartie sur ses chiffres à ce jour.

## Rendement

La liste des actifs donne le **gain** et le **TRI annuel** de chacun depuis la date affichée, jusqu'à sa dernière valorisation ; la page d'un actif les détaille. Le TRI annuel est un taux par an, quelle que soit la durée de la période.

Pour un actif qui a des **revenus et des coûts** dans le journal, comme un bien loué, les deux sont **tout compris** : ils mesurent votre argent, effet de levier de l'emprunt inclus. Sur sa page, **Tout compris** compte :

- comme valeurs, la valorisation de l'actif **moins le capital restant dû** de ses emprunts ;
- comme argent investi, le capital (acquisition, travaux, une vente en retrait) moins ce que les emprunts ont prêté, plus leurs échéances, moins les loyers et autres revenus, plus les charges, la quote-part d'impôt et les pénalités, les économies d'impôt notées dans ses catégories venant en déduction.

Les revenus et les coûts ne sont connus que par le journal. Pour un actif plus ancien que lui, le rendement tout compris part de la première valorisation à partir de la fin de l'année qui précède sa première écriture ; saisissez une valeur vers cette date. Avec un très petit apport, le taux peut être très élevé, ou ne pas exister.

Pour compter une **économie d'impôt sur le revenu** que le journal ne montre pas, enregistrez une **compensation** (voir [Journal](04-journal.md)) : en plus, une sous-catégorie d'une catégorie de revenus et de coûts de l'actif ; en moins, votre impôt sur le revenu.

**Valeur seule** laisse de côté les emprunts, les revenus et les coûts : c'est celui d'un placement, dont les revenus restent dans la valeur. Il compare des valeurs :

- **Gain** = valeur finale − valeur initiale − capital investi, moins ce qui a été retiré (ses catégories du capital, et l'acquisition).
- **TRI annuel** : le taux de rendement interne de ces montants datés et des deux valeurs, comme le TRI.PAIEMENTS d'un tableur. Un tiret quand il n'y en a pas, par exemple quand tout est perdu. Sur une courte période, le taux annuel extrapole beaucoup.
- Une ligne par année avec une valorisation (de la dernière valeur avant l'année à la dernière de l'année), une **depuis l'origine**, et, à partir de trois valorisations, une entre deux valeurs de votre choix.

L'origine est l'acquisition ; sans elle, une première valorisation plus ancienne que tous les flux ; sinon le premier flux. Pour un actif plus ancien que le journal, donnez donc une **acquisition**, ou une première valorisation datée d'avant son premier flux : sans l'une ni l'autre, ce qu'il valait avant le journal passe pour un gain.

Les **chiffres annuels** apparaissent pour un actif qui a des catégories de revenus et de coûts : chaque catégorie, sa quote-part des catégories partagées, les intérêts, l'assurance et les pénalités de ses emprunts, le **résultat net**, le **capital remboursé**, la **trésorerie nette** qu'il rapporte (ou coûte, en rouge) et la **variation de valeur**, qui laisse de côté le capital investi et reste vide pour une année sans valorisation. Les années sont celles du budget ; celle en cours est à ce jour.

Les emprunts d'un actif sont lus dans leurs échéanciers. Leurs écritures du journal ne sont donc pas comptées une seconde fois, même dans une catégorie de l'actif, et rembourser un emprunt n'est pas un capital investi : pour un bien acheté à crédit, l'acquisition donne son **coût total**, et les catégories du capital ne portent que ce qui s'ajoute, comme des travaux, ou le prix d'une vente. Ce qui a payé l'achat dans le journal, un apport par exemple, ne doit pas être aussi dans une catégorie du capital.
