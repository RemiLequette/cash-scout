# Livres et membres

Un **livre** est un ensemble de finances totalement séparé : son journal, ses comptes, ses données de référence et ses budgets. Rien n'est partagé entre les livres. Une organisation courante : un livre personnel par personne et un livre pour le foyer.

## Rôles

Chaque membre a un rôle dans chaque livre :

| Rôle             | Peut                                                    |
| ---------------- | ------------------------------------------------------- |
| **Propriétaire** | Tout, y compris les membres et les données de référence |
| **Éditeur**      | Saisir les opérations et les budgets                    |
| **Lecteur**      | Lire seulement                                          |

Un livre à un seul membre est privé ; à plusieurs, il est partagé.

L'onglet du navigateur porte le nom du livre ouvert et de la page affichée : un marque-page les reprend.

## Paramètres et membres

Ouvrez **Paramètres et membres** dans le menu du livre. Un propriétaire peut :

- **renommer** le livre ;
- choisir les **langues** du livre. Les catégories et comptes ont un nom dans chacune ; chaque membre les lit dans sa langue, ou dans la langue par défaut du livre quand une traduction manque ;
- choisir le **premier mois de l'année** (voir plus bas) ;
- en faire un **livre de démo** (voir plus bas) ;
- **ajouter ou retirer des membres**. Les utilisateurs sont créés par le super utilisateur, sur la page **Utilisateurs** ;
- supprimer le livre.

Un membre peut quitter un livre.

## Le premier mois de l'année

Par défaut l'année va de janvier à décembre. Si vos comptes suivent un autre rythme (une année scolaire, un exercice qui commence en juillet), choisissez son **premier mois** : une année compte toujours **12 mois**, à partir de celui-là.

- Une année porte le nom de l'année où elle **commence** : avec juillet, « 2026 » va de juillet 2026 à juin 2027, et s'affiche « 2026-2027 ».
- Les budgets, le tableau de bord, l'évolution et la planification des transferts suivent ce découpage, et les colonnes de mois commencent au premier mois.
- Les rendements, le patrimoine net et les emprunts restent en années civiles.
- Le mois ne peut plus changer dès qu'un **budget** existe, parce qu'une grille de 12 montants serait relue sur d'autres mois. Choisissez-le avant de budgéter.
- Il fait partie du fichier exporté.

## Livre de démo

Un livre de démo sert à montrer l'application sans montrer de vrais comptes. Il est **montré à une date fixe**, sa **date de démo**, au lieu d'aujourd'hui : son histoire reste la même quel que soit le jour où on le montre.

- Partout dans ce livre, « aujourd'hui » est la date de démo : la ligne _aujourd'hui_ du journal, les prévisions passées, la projection de trésorerie, le mois en cours du tableau de bord et du budget, les rendements, les emprunts et la date proposée pour une nouvelle opération.
- Un badge **Démo** avec cette date s'affiche à côté du nom du livre.
- Le livre reste modifiable, pour la démonstration.
- La date de démo fait partie du fichier exporté : un livre de démo importé est prêt à montrer.

Pour en faire un vrai livre, videz la date de démo dans **Paramètres et membres**.

## Annuler et rétablir

Les flèches **↶** et **↷**, en haut à droite, annulent et rétablissent vos dernières modifications dans le livre ouvert ; **Ctrl+Z** et **Ctrl+Y** (ou **Ctrl+Maj+Z**) font de même, sauf dans un champ en cours de saisie, où ils agissent sur le texte.

- Une modification est tout ce qu'un enregistrement a changé : un virement et ses deux écritures, un plan d'emprunt et ses échéances, l'import d'un relevé s'annulent d'un coup.
- Les **20 dernières** modifications de chaque membre sont gardées, d'une session à l'autre et quelle que soit la fenêtre qui les a faites.
- Vous n'annulez que les vôtres. Si quelqu'un a changé depuis ce que vous voulez annuler, ou utilisé ce que vous aviez créé, l'annulation est refusée et rien ne bouge.
- Une nouvelle modification efface ce qui pouvait être rétabli.
- Les paramètres du livre, ses langues et ses membres ne s'annulent pas. Un lecteur n'a pas les flèches.

## Exporter et importer un livre

**Exporter le livre**, dans le menu du livre (tous les rôles, lecteurs compris), télécharge tout le livre dans un fichier : données de référence, comptes, journal, emprunts, actifs et leurs valorisations, budgets, règles et relevés importés. Les membres n'en font pas partie.

**Importer un livre**, sur la liste des livres, crée un **nouveau** livre à partir d'un tel fichier, sur cette installation ou une autre ; vous en êtes le propriétaire. Rien n'est jamais fusionné ni remplacé : pour revenir à une copie, importez-la, comparez, puis supprimez l'ancien livre. Une installation plus ancienne que celle qui a écrit le fichier peut le refuser : mettez-la à jour d'abord.

Le fichier contient en clair les numéros de compte et les libellés de la banque : rangez-le comme un relevé. Celui d'un lecteur est complet lui aussi, relevés importés et règles compris. Un membre qui l'a exporté en garde la copie, et peut l'importer, même après avoir été retiré du livre.

## Le super utilisateur

Le super utilisateur gère l'installation : il crée les utilisateurs et fixe leur mot de passe initial. Il **ne voit pas** les données d'un livre dont il n'est pas membre.

## Votre mot de passe

**Changer mon mot de passe** se trouve dans le menu. Vos autres appareils sont déconnectés ; celui-ci reste connecté.
