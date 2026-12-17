# Assistant

Un assistant IA (Claude, par exemple) peut **lire** vos livres pour répondre à vos questions : où l'année va atterrir, pourquoi une catégorie dérape, comment a évolué votre patrimoine. Il n'écrit jamais : il ne peut rien ajouter, modifier ni supprimer.

## Donner l'accès

1. Ouvrez le menu, puis **Accès assistant**.
2. Donnez un nom au jeton (l'appareil ou l'assistant concerné) et **Créez**-le.
3. Copiez le jeton tout de suite : il est affiché **une seule fois** et ne peut plus être relu. Si vous le perdez, révoquez-le et faites-en un autre.

Le jeton agit comme vous, avec vos droits dans chaque livre : il voit les livres dont vous êtes membre, et rien d'autre. **Révoquez**-le depuis la même liste dès que vous ne vous en servez plus ; la liste indique quand chaque jeton a servi pour la dernière fois.

## Connecter un assistant

L'assistant s'adresse à `https://<votre serveur>/api/mcp` et envoie le jeton dans `Authorization: Bearer <jeton>`. Dans Claude Code :

```
claude mcp add --transport http cash-scout https://<votre serveur>/api/mcp --header "Authorization: Bearer <jeton>"
```

Les assistants qui n'offrent qu'une fenêtre de connexion (OAuth) ne peuvent pas encore se connecter.

## Ce qu'il peut lire

Les livres dont vous êtes membre et leurs données de référence, le journal (avec des filtres), les soldes des comptes, la projection de trésorerie, le tableau de bord annuel et la vue d'ensemble des années, les budgets, le patrimoine net, les actifs et leurs rendements, les emprunts et leurs échéanciers.

## Vos données

Ce que l'assistant lit est envoyé à l'entreprise qui l'exploite. Ne demandez que ce que vous acceptez de lui confier, et prenez un jeton par assistant pour pouvoir en révoquer un sans les autres.
