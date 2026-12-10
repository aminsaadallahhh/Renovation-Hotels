// Reference data: roles, trades, defect categories, and the common defects proposed per category.
// "Autre" always allows free input.

export const ROLE_LABELS: [string, string][] = [
  ['admin', 'Administrateur'],
  ['chef_chantier', 'Manager'],
  ['ouvrier', 'Ouvrier'],
  ['client', 'Client (avancement des travaux seulement)'],
];

export const TRADES: [string, string][] = [
  ['electricien', 'Électricien'], ['plombier', 'Plombier'], ['peintre', 'Peintre'],
  ['plaquiste', 'Plaquiste / staffeur'], ['menuisier_bois', 'Menuisier bois'],
  ['menuisier_alu', 'Menuisier aluminium'], ['carreleur', 'Carreleur'],
  ['climatisation', 'Technicien climatisation'], ['polyvalent', 'Staff polyvalent'], ['macon', 'Maçon'],
];

export const CATEGORIES: [string, string, string][] = [
  ['electricite', 'Électricité', 'electricien'], ['plomberie', 'Plomberie', 'plombier'],
  ['peinture', 'Peinture', 'peintre'], ['faux_plafond', 'Faux plafond', 'plaquiste'],
  ['eclairage', 'Éclairage', 'electricien'], ['menuiserie_bois', 'Menuiserie bois', 'menuisier_bois'],
  ['menuiserie_alu', 'Menuiserie aluminium', 'menuisier_alu'], ['sol', 'Revêtement de sol', 'carreleur'],
  ['mural', 'Revêtement mural', 'peintre'], ['climatisation', 'Climatisation', 'climatisation'],
  ['etancheite', 'Étanchéité', 'plombier'], ['serrurerie', 'Serrurerie', 'polyvalent'],
  ['sanitaires', 'Sanitaires', 'plombier'], ['mobilier', 'Mobilier', 'polyvalent'],
  ['autres', 'Autres', 'polyvalent'], ['maconnerie', 'Maçonnerie / démolition', 'macon'],
];

// Removed because already covered by a survey box: broken tiles, humidity, entrance door lock.
export const DEFECT_TEMPLATES: Record<string, string[]> = {
  electricite: [
    'Prise électrique manquante', 'Prise électrique défectueuse ou cassée', 'Interrupteur défectueux',
    'Câbles apparents', 'Disjoncteur qui saute', 'Tableau électrique à reprendre', 'Prise USB à installer',
    'Prise TV / réseau à installer', 'Sonnette ou carte d’accès hors service',
  ],
  plomberie: [
    'Fuite d’eau', 'Robinet défectueux', 'Chasse d’eau qui fuit', 'Évacuation bouchée', 'Pression d’eau faible',
    'Eau chaude insuffisante', 'Siphon à remplacer', 'Mauvaises odeurs d’égout', 'Flexible de douche à remplacer',
  ],
  peinture: [
    'Peinture écaillée', 'Taches sur les murs', 'Traces d’humidité', 'Fissures à reboucher', 'Teinte non uniforme',
    'Retouches après travaux', 'Plinthes à repeindre', 'Porte à repeindre',
  ],
  faux_plafond: [
    'Plaque de faux plafond cassée', 'Plaque tachée ou humide', 'Fissure au plafond', 'Trappe de visite à poser',
    'Joint de plafond fissuré', 'Corniche ou moulure abîmée', 'Affaissement du plafond',
  ],
  eclairage: [
    'Ampoule à remplacer', 'Luminaire défectueux', 'Spot encastré manquant', 'Lampe de chevet hors service',
    'Éclairage de salle de bain défectueux', 'Bandeau LED à remplacer', 'Veilleuse ou balisage à installer',
  ],
  menuiserie_bois: [
    'Porte qui ferme mal', 'Porte abîmée', 'Placard ou penderie abîmé', 'Charnière à remplacer', 'Tête de lit abîmée',
    'Plinthe en bois décollée', 'Poignée de placard manquante', 'Bureau ou tablette à réparer',
  ],
  menuiserie_alu: [
    'Fenêtre qui ferme mal', 'Joint de fenêtre usé', 'Vitre cassée ou fêlée', 'Baie coulissante bloquée',
    'Moustiquaire abîmée', 'Volet roulant bloqué', 'Poignée de fenêtre cassée',
  ],
  sol: [
    'Carreau qui sonne creux', 'Joints de carrelage à refaire', 'Parquet abîmé ou rayé',
    'Moquette tachée ou usée', 'Seuil de porte à poser', 'Sol non plan',
  ],
  mural: [
    'Faïence cassée', 'Papier peint décollé', 'Joints de faïence noircis', 'Revêtement mural abîmé', 'Crédence à remplacer',
  ],
  climatisation: [
    'Climatisation ne refroidit pas', 'Climatisation bruyante', 'Fuite d’eau du climatiseur', 'Télécommande manquante',
    'Thermostat défectueux', 'Filtre à nettoyer ou remplacer', 'Grille de ventilation abîmée',
  ],
  etancheite: ['Joint silicone de douche à refaire', 'Joint de baignoire à refaire', 'Étanchéité du balcon'],
  serrurerie: [
    'Serrure électronique hors service', 'Judas manquant', 'Ferme-porte à régler',
    'Entrebâilleur manquant', 'Coffre-fort défectueux',
  ],
  sanitaires: [
    'Lavabo fissuré', 'WC fissuré ou instable', 'Abattant WC à remplacer', 'Paroi de douche cassée',
    'Baignoire abîmée', 'Miroir cassé', 'Accessoires de salle de bain manquants', 'Sèche-cheveux hors service',
  ],
  mobilier: [
    'Lit abîmé', 'Matelas à remplacer', 'Chaise ou fauteuil abîmé', 'Table de chevet abîmée', 'Rideaux abîmés',
    'Tringle à rideaux tombée', 'Réfrigérateur ou minibar hors service', 'Télévision hors service',
  ],
  maconnerie: [],
  autres: [],
};

export const CATEGORY_LABEL: Record<string, string> = Object.fromEntries(CATEGORIES.map(([c, l]) => [c, l]));
export const CATEGORY_TRADE: Record<string, string> = Object.fromEntries(CATEGORIES.map(([c, , t]) => [c, t]));
export const TRADE_LABEL: Record<string, string> = Object.fromEntries(TRADES);
