# Relevés bancaires

**Importer un relevé**, dans le menu du livre, fait entrer dans le journal les lignes d'un export de la banque. Il est réservé aux éditeurs et aux propriétaires du livre : un relevé contient des numéros de compte et des libellés.

## 1. Lire le fichier

Choisissez le **compte** et le **fichier** exporté par la banque : CSV, ou Excel (`.xlsx`, `.xls`, la première feuille). Le séparateur et l'encodage d'un CSV sont devinés.

Un **format d'import** dit où sont, dans le fichier, ce dont l'application a besoin : la date, le montant, la description, et le solde et le numéro de compte s'il y en a. Toutes les autres colonnes sont **conservées telles quelles** : la revue les montre et les règles peuvent s'en servir. Un livre commence sans format : le premier fichier de chaque banque en crée un. Quand les colonnes du fichier sont exactement celles d'un format du livre (majuscules et accents mis à part), il est reconnu et choisi tout seul ; la liste **Format** permet d'en prendre un autre. Sinon, l'écran du format s'ouvre avec une proposition, tirée des noms des colonnes et de leurs valeurs :

- la **ligne des en-têtes**, quand des lignes de titre la précèdent ;
- un tableau des **colonnes du fichier**, avec une valeur en exemple, où l'on choisit l'**interprétation** de chacune ; sans interprétation, une colonne est conservée telle quelle. La date d'opération, la description et le montant sont obligatoires. Le montant est soit une colonne signée, soit une colonne de débit et une de crédit ;
- le choix ne propose que ce qu'aucune autre colonne n'a déjà pris, sauf la description : plusieurs colonnes peuvent la former, et leurs textes sont mis bout à bout. Elle devient la description des écritures créées ;
- quand la description est un texte structuré, comme `/TRTP/SEPA/NAME/Acme/REMI/…` chez ABN AMRO, la **balise à extraire** (`NAME`) en prend la valeur (`Acme`) comme description. Ce champ n'apparaît que pour une telle description ;
- le **format des dates** et le **séparateur décimal** des montants et du solde.

L'aperçu suit les changements. **Enregistrer** garde le format sous son nom, dans le livre : les fichiers suivants de la même banque seront reconnus. **Modifier le format** et **Nouveau format** rouvrent cet écran.

La section **Formats d'import**, en bas de la page, liste les formats du livre : on y renomme un format et on change ses colonnes avec **Modifier le format**, ou on le supprime. Les relevés déjà gardés gardent le nom de leur format.

Le fichier est lu et affiché ligne par ligne, avec la somme des lignes et un avertissement quand les soldes de la banque ne se raccordent pas. Rien n'est encore enregistré.

**Garder pour la revue** enregistre les lignes comme un relevé dans la liste en dessous : la revue peut durer plusieurs séances. Une ligne qu'un relevé plus ancien du même compte contient déjà est marquée **Déjà vue** : deux exports qui se chevauchent ne comptent pas deux fois ce qu'ils ont en commun.

## 2. Revoir les lignes

**Ouvrez** un relevé gardé. Chaque ligne à revoir est l'une de ces choses :

- **Une nouvelle écriture** : choisissez sa sous-catégorie. La description est la contrepartie de la banque, et peut être réécrite.
- **Une écriture déjà dans le journal** : la ligne propose de la **pointer** au lieu de créer un doublon. Une écriture déjà pointée est proposée pour le **même montant** à **5 jours près**. Une **prévision** est proposée à **10 jours** près et à **10 %** près de son montant : une facture un peu plus forte que prévu est donc retrouvée, et elle prend alors le montant de la banque. Cliquez la proposition pour l'accepter. **Accepter les rapprochements proposés** ne prend que ceux du montant exact. Pour toute autre prévision, **Choisir une prévision** liste les prévisions libres du compte. Une [ventilation](04-journal.md) prévue est proposée comme **une seule** écriture, pour son **montant bancaire** (la somme de ses parts), avec ses parts entre parenthèses. À l'import, les parts gardent leur montant, sauf le **solde**, qui prend l'écart avec la banque ; toutes prennent la date de la banque.

L'écran avertit des **prévisions de la période qu'aucune ligne n'est** : si une ligne est l'une d'elles, choisissez-la, sinon l'écriture sera créée en double.

- **Ignorée** : la ligne est laissée de côté, par exemple une ligne **déjà vue**, ou le côté d'un transfert que vous avez saisi vous-même et déjà pointé.

- **Proposée par une règle** : voir plus bas. Les règles ne font que proposer ; **Accepter les propositions des règles** les valide.

Cochez plusieurs lignes pour leur donner la même sous-catégorie ou les ignorer ensemble. Les filtres montrent les lignes à revoir, validées, ignorées et importées. Au-dessus du tableau, **Chercher** cherche dans la description et dans toutes les cellules de la ligne, **Règle appliquée** garde les lignes qu'une règle a proposées (ou celles qu'aucune règle n'a touchées) et **Sous-catégorie** garde les lignes ayant cette sous-catégorie ; ils se combinent avec le filtre de statut. Cliquez sur le titre **Date**, **Description** ou **Montant** pour trier dessus, une deuxième fois pour inverser, une troisième pour revenir à l'ordre du fichier.

### Les transferts

Il n'y a pas de détection : **vous créez le transfert depuis un côté**. Sur la ligne, **Transfert avec le compte…** choisit l'autre compte du livre (même devise ; le livre doit avoir une sous-catégorie de transfert). L'import crée les deux côtés : celui du relevé, pointé, et l'autre, **non pointé**. Quand vous importez le relevé de l'autre compte, sa ligne **propose de pointer** ce côté. Annuler l'import supprime le transfert, sauf si l'autre côté a été pointé entre-temps. Choisir dans la liste une sous-catégorie d'une catégorie de transfert demande aussitôt l'autre compte, et une ligne ou une règle qui n'en a pas est refusée. Une règle peut aussi proposer un transfert (voir plus bas).

### Les ventilations

Une ligne qui a une sous-catégorie peut devenir une [ventilation](04-journal.md) : **Ventiler** ouvre ses parts. Vous donnez les **parts fixes** (sous-catégorie, description, montant signé) ; la sous-catégorie de la ligne est le **solde**, qui prend ce que les parts laissent du montant de la banque. L'import crée la ventilation, pointée. **Retirer la ventilation** en refait une écriture simple. Annuler l'import supprime la ventilation entière, sauf si l'une de ses parts a changé depuis.

## Les règles

La section **Règles** de l'écran d'import liste les règles du livre. Une règle est **commune** à toutes les banques, ou propre à un **format**. Un relevé essaie d'abord les règles de son format, puis les règles communes, chaque groupe dans son ordre : la première qui convient à une ligne l'emporte. Le [label](04-projects.md) est choisi à part : il vient de la première règle qui convient et en a un, si bien qu'une règle peut ne donner qu'un label et laisser une autre donner la sous-catégorie. Supprimer un format supprime ses règles. Une règle a des **conditions** (une cellule de la ligne contient un texte ; pour une règle d'un format, une colonne précise contient un texte ; entrées ou sorties d'argent ; un montant minimum ou maximum) et des **actions** (une sous-catégorie, un label, une nouvelle description, ou ignorer la ligne). Une ligne ignorée et un transfert n'ont pas de label. Avec une sous-catégorie de transfert, la règle peut nommer l'**autre compte** : la ligne devient un transfert avec lui (la règle est laissée de côté pour un relevé de ce compte-là ou d'une autre devise). Avec une autre sous-catégorie, **Ventiler** lui donne des **parts fixes** : la ligne devient une ventilation dont la sous-catégorie de la règle est le solde. Par exemple, une règle sur « EDF » avec une part Électricité de −80 et Gaz en solde partage chaque prélèvement, le gaz prenant ce qui varie. Les règles sont conservées avec le livre : vous pouvez les modifier, les réordonner ou les supprimer à tout moment. Supprimer une règle retire ce qu'elle proposait aux lignes pas encore acceptées.

Les règles sont essayées sur un relevé quand il est gardé, puis à nouveau avec **Essayer les règles**, qui suit les règles telles qu'elles sont pour les propositions que vous n'avez pas modifiées à la main. Elles ne font que proposer : la ligne montre sa sous-catégorie, avec le nom de la règle, et reste à revoir jusqu'à ce que vous l'acceptiez. Une ligne qui peut être rapprochée d'une écriture du journal n'est pas acceptée en bloc.

Sous chaque ligne à revoir, la liste **Label** montre le label proposé, à changer ou retirer avant l'import. Une ventilation le donne à toutes ses parts. Une ligne rapprochée d'une écriture ne lui donne son label que si l'écriture n'en a pas.

Quand vous classez une ligne à la main, une note propose de **créer une règle** pour elle, et dit combien d'autres lignes à revoir du relevé elle concernerait. **Créer une règle** reste disponible sur toute ligne qui a une sous-catégorie. Le formulaire est rempli avec la description de la ligne, pour que les relevés suivants demandent moins de travail. Le formulaire dit combien de lignes à revoir du relevé la règle concerne.

## Créer ce qui manque

Le **+** à côté d'une liste crée l'élément sans quitter l'écran, et le sélectionne :

- un **compte**, sur l'écran d'import et dans une règle (un compte bancaire, dans la devise du livre sauf si vous en choisissez une autre) ;
- une **sous-catégorie**, sur une ligne, pour les lignes cochées et dans une règle. Choisissez sa catégorie, ou créez-la avec une nature et un groupe (facultatif), qui peut être nouveau lui aussi. Depuis une ligne, le nom part de la colonne de catégorie de la banque, s'il y en a une. Si une sous-catégorie de ce nom existe déjà (accents et majuscules ignorés), elle est proposée : **Utiliser** la prend, **Restaurer et utiliser** la sort des archives, et la même catégorie ne peut pas la recevoir deux fois ;

L'élément est nommé dans la langue par défaut du livre. Les autres noms, les couleurs et l'ordre se règlent dans les données de référence.

Dans une règle, le texte est cherché sans tenir compte des majuscules ni des accents. Une **description** remplace celle de la ligne dans l'écriture.

## 3. Importer

**Importer** écrit d'un coup les lignes validées dans le journal :

- une nouvelle ligne devient une écriture **pointée**, à la date de la banque ;
- une écriture rapprochée est **pointée** et prend la date de la banque (une prévision garde son [mois du budget](04-journal.md)), et pour une prévision le montant de la banque (le côté d'un transfert garde sa date et son montant).

Quand plus aucune ligne n'est à revoir et que le relevé donne un solde, l'écran propose de **régler le solde initial** du compte pour que le compte corresponde au dernier solde du relevé. Il montre l'ancien et le nouveau montant ; la case n'est cochée d'office que si le compte n'a encore aucune écriture. Pour un compte dans une autre devise, indiquez le taux de change de l'import.

**Annuler l'import** supprime les écritures créées et rend aux écritures pointées leur date, leur montant et leur état ; les lignes redeviennent validées. Une écriture que vous avez modifiée ou supprimée depuis est laissée telle quelle. Le solde initial n'est pas rétabli.

Supprimer un relevé ne touche pas au journal. Ses lignes ne sont plus reconnues comme déjà vues.
