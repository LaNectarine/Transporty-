import type { Mode } from './types';

export interface ModeBalance {
  /** rayon desservi autour d'un arrêt, m */
  radius: number;
  /** places par véhicule */
  capacity: number;
  speedKmh: number;
  /** attrait du mode : multiplie la demande */
  speedFactor: number;
  costKm: number;
  costStop: number;
  costVehicle: number;
  /** entretien mensuel */
  upkeepVehicle: number;
  upkeepKm: number;
  /** nombre maximal de véhicules sur une ligne : au-delà, ils se gênent */
  maxVehicles: number;
  /** préférence des voyageurs quand plusieurs lignes desservent le même endroit */
  appeal: number;
  /** voyageurs mensuels du réseau nécessaires pour débloquer le mode */
  unlockRiders: number;
}

export interface Balance {
  startMoney: number;
  /** durée d'un mois de jeu à vitesse ×1, en secondes */
  monthSeconds: number;
  /** temps maximal pris en compte par image, en secondes */
  maxFrameDt: number;
  /** trajets mensuels par habitant desservi, quand les destinations sont bien couvertes */
  tripsPerResident: number;
  destGain: number;
  /** part des destinations d'une ligne en correspondance dont on profite */
  transferShare: number;
  transferDistM: number;
  fare: number;
  /** frais de structure : chaque ligne coûte ce montant par mois, multiplié par le nombre de lignes du réseau */
  overheadPerLine: number;
  /** au-delà de ce nombre de lignes, les frais par ligne ne montent plus */
  overheadMaxLines: number;
  /** subvention mensuelle quand toute la population est desservie */
  subsidyMax: number;
  refundShare: number;
  serviceHoursPerMonth: number;
  /** remplissage moyen d'un véhicule sur un aller-retour, en parts de sa capacité */
  turnover: number;
  offMapLinkDistM: number;
  /** une station de métro posée à moins de cette distance d'un lieu connu s'y aimante */
  metroMagnetM: number;
  /** part des habitants d'une gare hors carte qui prennent réellement le RER */
  offMapPopShare: number;
  modes: Record<Mode, ModeBalance>;
  milestones: number[];
  /** hauteur gagnée par les immeubles : part de croissance du quartier × ce facteur */
  growthRise: number;
  /** un habitant donne des nouvelles d'une ligne tous les N mois */
  voiceEveryMonths: number;
  /**
   * CO₂ évité : part des voyageurs qui auraient pris la voiture, part de la ligne parcourue par un trajet moyen,
   * et grammes de CO₂ épargnés par voyageur et par kilomètre selon le mode (voiture ≈ 120 g, moins ce qu'émet le mode)
   */
  co2: { carShare: number; tripShare: number; savedPerKm: Record<Mode, number> };
  /** Duel avec le réseau réel : arrêts supposés tous les N mètres, quartier relié si un arrêt est à moins de R mètres, prime par manche gagnée. */
  duel: { stopGapM: Record<Mode, number>; districtRadiusM: number; bonus: number };
  /** Demandes des habitants. */
  /**
   * parkings relais, à l'entrée de la ville : chacun amène `pop` automobilistes aux lignes qui ont un arrêt
   * à moins de `linkM` ; il se pose à moins de `edgeM` du bord de la carte, à `gapM` au moins d'un autre
   */
  /** La journée d'une ligne : part des voyageurs et part des places offertes à chaque moment. */
  periods: Record<'peak' | 'day' | 'off', { capacity: number; demand: number }>;
  /** `pop` : places d'un parking (plafond) ; il attire `base` automobilistes venus de plus loin, plus `share` des habitants à moins de `catchM` */
  parking: { cost: number; upkeep: number; pop: number; base: number; share: number; catchM: number; edgeM: number; linkM: number; gapM: number; max: number };
  /** améliorations de ligne : effets (multiplicateurs) et prix */
  upgrades: {
    /** voie rapide : prix [fixe, par km] selon le mode */
    lane: { speed: number; demand: number; cost: Record<Mode, [number, number]> };
    /** véhicules longs : prix en part du prix des véhicules de la ligne */
    long: { capacity: number; upkeep: number; cost: number };
    /** service de nuit : prix en part du prix d'un véhicule */
    night: { demand: number; upkeep: number; cost: number; offCapacity: number };
    /** arrêts confortables : prix en part du prix des arrêts de la ligne */
    comfort: { appeal: number; demand: number; cost: number };
  };
  goals: import('./goals').GoalsRules;
  requests: {
    maxActive: number;
    /** part des demandes qui sont un défi de trajet (aller de a à b en un temps donné) */
    timeChance: number;
    /** histoires d'habitants : mois de la première, pause entre deux, prime de fin, distances au quartier */
    storyFirstMonth: number;
    storyGapMonths: number;
    storyBonus: number;
    storyMinDistM: number;
    storyMaxDistM: number;
    /** mois de la première demande, puis écart entre deux arrivées */
    firstMonth: number;
    everyMonths: number;
    minDistM: number;
    maxDistM: number;
    /** part des demandes qui exigent un tram ou un métro direct, une fois ces modes débloqués */
    directChance: number;
    rerChance: number;
    /** primes : [fixe, par mètre entre les deux lieux] */
    /** part des demandes qui portent sur des habitants encore sans transport */
    serveChance: number;
    /** rayon du quartier concerné, habitants minimum, part desservie au-dessus de laquelle on ne demande plus, part à atteindre */
    serveRadiusM: number;
    serveMinPop: number;
    serveMaxServed: number;
    serveGoal: number;
    /** zones d'activités ajoutées aux lieux connus */
    activityZones: number;
    /** `serve` : [fixe, par habitant] */
    reward: { link: [number, number]; tram: [number, number]; metro: [number, number]; rer: number; serve: [number, number] };
  };
  /** Événements en ville : premier mois possible, délai d'annonce, pause entre deux, rayon de desserte, surcroît de demande, prime de base. */
  events: { firstMonth: number; announceMonths: number; gapMonths: number; radiusM: number; boost: number; reward: number };
  /** La ville grandit là où elle est desservie : pas en mois, croissance annuelle et plafond par mode (parts de la population d'origine). */
  growth: { everyMonths: number; minPop: number; yearly: Record<Mode, number>; cap: Record<Mode, number> };
  /** Gratuité : l'objectif de fin de partie. */
  free: {
    /** part d'habitants desservis à partir de laquelle elle est proposée (il faut aussi le RER) */
    unlockShare: number;
    /** ce que la métropole verse par voyageur, à la place du billet */
    compensation: number;
    /** les transports gratuits attirent davantage */
    demandBoost: number;
    /** mois consécutifs sans déficit pour réussir */
    monthsToWin: number;
  };
}

/** Tous les réglages du jeu. Rien d'autre dans le code ne doit contenir de valeur d'équilibrage. */
export const BALANCE: Balance = {
  startMoney: 500_000,
  monthSeconds: 40,
  maxFrameDt: 0.25,
  tripsPerResident: 2.5,
  destGain: 6,
  transferShare: 0.3,
  transferDistM: 150,
  fare: 0.8,
  overheadPerLine: 250,
  overheadMaxLines: 30,
  subsidyMax: 60_000,
  refundShare: 0.5,
  serviceHoursPerMonth: 450,
  turnover: 0.3,
  offMapLinkDistM: 300,
  metroMagnetM: 220,
  offMapPopShare: 0.4,
  modes: {
    bus: { radius: 350, capacity: 60, speedKmh: 18, speedFactor: 1.0, costKm: 8_000, costStop: 2_000, costVehicle: 25_000, upkeepVehicle: 2_500, upkeepKm: 100, maxVehicles: 8, appeal: 1, unlockRiders: 0 },
    boat: { radius: 500, capacity: 150, speedKmh: 25, speedFactor: 1.3, costKm: 3_000, costStop: 40_000, costVehicle: 120_000, upkeepVehicle: 5_000, upkeepKm: 150, maxVehicles: 6, appeal: 2, unlockRiders: 120_000 },
    tram: { radius: 500, capacity: 200, speedKmh: 22, speedFactor: 1.4, costKm: 100_000, costStop: 20_000, costVehicle: 200_000, upkeepVehicle: 6_000, upkeepKm: 600, maxVehicles: 10, appeal: 2.5, unlockRiders: 250_000 },
    metro: { radius: 700, capacity: 500, speedKmh: 35, speedFactor: 2.0, costKm: 320_000, costStop: 100_000, costVehicle: 600_000, upkeepVehicle: 14_000, upkeepKm: 2_000, maxVehicles: 12, appeal: 5, unlockRiders: 500_000 },
    rer: { radius: 1000, capacity: 900, speedKmh: 60, speedFactor: 2.0, costKm: 200_000, costStop: 60_000, costVehicle: 800_000, upkeepVehicle: 18_000, upkeepKm: 1_000, maxVehicles: 8, appeal: 5, unlockRiders: 800_000 },
  },
  milestones: [0.25, 0.5, 0.75],
  growthRise: 2,
  voiceEveryMonths: 3,
  // Un voyageur sur trois aurait pris la voiture (les autres marchaient, pédalaient ou ne se déplaçaient pas).
  // Grammes de CO₂ épargnés par voyageur et par km, d'après les facteurs de l'ADEME : une voiture thermique émet
  // environ 218 g/km, soit 155 g par personne à 1,4 occupant ; un bus 113 g, un tram ou un métro 4 g, un train
  // de banlieue 10 g. Une navette à moteur diesel fait à peine mieux que la voiture.
  co2: { carShare: 0.35, tripShare: 0.4, savedPerKm: { bus: 42, boat: 15, tram: 151, metro: 151, rer: 145 } },
  duel: { stopGapM: { bus: 350, boat: 2000, tram: 500, metro: 800, rer: 2000 }, districtRadiusM: 400, bonus: 50000 },
  // La journée d'une ligne : chaque moment a sa part des voyageurs et sa part des places offertes.
  // Les heures de pointe concentrent la demande plus que les places : c'est là qu'une ligne sature d'abord.
  periods: {
    peak: { capacity: 0.35, demand: 0.4 },
    day: { capacity: 0.45, demand: 0.45 },
    off: { capacity: 0.2, demand: 0.15 },
  },
  parking: { cost: 120_000, upkeep: 1_500, pop: 6_000, base: 1_000, share: 0.2, catchM: 2500, edgeM: 1500, linkM: 300, gapM: 1200, max: 6 },
  upgrades: {
    lane: { speed: 1.25, demand: 1.08, cost: { bus: [30_000, 6_000], boat: [60_000, 4_000], tram: [90_000, 18_000], metro: [250_000, 40_000], rer: [250_000, 25_000] } },
    long: { capacity: 1.4, upkeep: 1.15, cost: 0.4 },
    night: { demand: 1.12, upkeep: 1.12, cost: 0.5, offCapacity: 1.5 },
    comfort: { appeal: 1.3, demand: 1.05, cost: 0.5 },
  },
  // Contrats de la métropole, paliers de réseau et objectif climat : des buts au long cours, sans fin de partie.
  goals: {
    firstMonth: 4,
    gapMonths: 3,
    months: 12,
    tierRiders: 100_000,
    perks: { subsidy: 150_000, fares: 1.03, upkeep: 0.96, demand: 1.03 },
    climate: { firstKg: 20_000, growth: 1.3, rewardPerTonne: 1_000 },
  },
  requests: {
    maxActive: 3,
    timeChance: 0.25,
    storyFirstMonth: 6,
    storyGapMonths: 5,
    storyBonus: 60_000,
    storyMinDistM: 1200,
    storyMaxDistM: 7000,
    firstMonth: 2,
    everyMonths: 4,
    minDistM: 1500,
    maxDistM: 6000,
    directChance: 0.45,
    rerChance: 0.2,
    serveChance: 0.5,
    serveRadiusM: 500,
    serveMinPop: 1500,
    serveMaxServed: 0.15,
    serveGoal: 0.4,
    activityZones: 8,
    reward: { link: [20_000, 8], tram: [80_000, 25], metro: [250_000, 80], rer: 400_000, serve: [15_000, 4] },
  },
  events: { firstMonth: 5, announceMonths: 3, gapMonths: 4, radiusM: 400, boost: 1.3, reward: 60_000 },
  growth: {
    everyMonths: 3,
    minPop: 40,
    yearly: { bus: 0.005, boat: 0.01, tram: 0.015, metro: 0.025, rer: 0.015 },
    cap: { bus: 0.05, boat: 0.1, tram: 0.15, metro: 0.3, rer: 0.15 },
  },
  free: { unlockShare: 0.75, compensation: 0.35, demandBoost: 1.25, monthsToWin: 12 },
};
