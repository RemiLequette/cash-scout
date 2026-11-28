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

Certaines catégories concernent plusieurs actifs sans appartenir à l'un : l'impôt sur les revenus fonciers se paie en un seul montant. **Partager une catégorie** liste les actifs qui la partagent et, si vous le voulez, des pourcentages pour une année : ils nomment chaque actif et font 100. Cela ne note que la façon dont la catégorie est partagée ; la répartir entre les actifs viendra avec leurs rendements. Une catégorie est soit celle d'un actif, soit partagée.
