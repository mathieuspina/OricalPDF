// Extensions signées : trousseau des clés PUBLIQUES de production (Ed25519, SPKI DER en base64), lu par le processus principal (ext-main.js).
// Plusieurs clés possibles (rotation) ; révoquer une clé = la retirer à la version suivante. La clé PRIVÉE n'est JAMAIS dans le dépôt
// (support amovible chiffré hors dépôt, voir docs/EXTENSIONS.md § 6) ; scripts/ext-keygen.js affiche la ligne à ajouter ici.
// Clé de TEST : jamais ici ; ORICALPDF_TEST_EXT_PUBKEY (« keyId:base64 »), prise en compte seulement en mode test (ext-main.js).
module.exports = {
  // clé de production créée le 2026-12-10 (ext-keygen --key-id orical-2026) ; clé privée hors dépôt, avec une copie de secours séparée
  'orical-2026': 'MCowBQYDK2VwAyEABVNjdvJKODQzpU52+8qQzPqz9fNBzr/cnV0hpTzqFEk=',
};
