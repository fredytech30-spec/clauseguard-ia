import type { ContractRole, ContractType, Lang } from '@/lib/types';

export interface HeroSnippet {
  id: string;
  label: Record<Lang, string>;
  contractType: ContractType;
  role: ContractRole;
  excerpt: string;
}

export interface SampleContract {
  id: string;
  title: Record<Lang, string>;
  subtitle: Record<Lang, string>;
  fileName: string;
  contractType: ContractType;
  defaultRole: ContractRole;
  estimatedValue: string;
  pageCount: number;
  text: string;
}

export const HERO_SNIPPETS: HeroSnippet[] = [
  {
    id: 'snippet-non-compete',
    label: {
      fr: 'Non-concurrence',
      en: 'Non-Compete',
    },
    contractType: 'employment',
    role: 'employee',
    excerpt:
      'Article 11 — Clause de non-concurrence : À l’issue du présent contrat, quelle qu’en soit la cause, le Salarié s’interdit formellement de travailler directement ou indirectement pour toute entreprise concurrente en Europe pendant une durée de 24 mois, sans contrepartie financière additionnelle.',
  },
  {
    id: 'snippet-late-penalties',
    label: {
      fr: 'Pénalités de retard',
      en: 'Late Penalties',
    },
    contractType: 'lease',
    role: 'tenant',
    excerpt:
      'Article 9 — Clause pénale et dépôt de garantie : En cas de retard de paiement ou de rupture anticipée du bail avant l’échéance annuelle, une pénalité de 2 mois de loyer et une clause pénale de 15 % seront immédiatement exigibles. Une retenue forfaitaire de 450 € sera automatiquement effectuée sur le dépôt de garantie sans justificatif.',
  },
  {
    id: 'snippet-ip-assignment',
    label: {
      fr: 'Cession PI',
      en: 'IP Assignment',
    },
    contractType: 'freelance',
    role: 'freelancer',
    excerpt:
      'Article 7 — Propriété Intellectuelle et Responsabilité : Le Prestataire cède de manière exclusive et irrévocable l’intégralité des droits de propriété intellectuelle sur les livrables dès leur création, indépendamment du paiement effectif des factures. La responsabilité du Prestataire est illimitée pour tous dommages directs et indirects.',
  },
];

export const SAMPLE_CONTRACTS: SampleContract[] = [
  {
    id: 'sample-freelance-msa',
    title: {
      fr: 'Contrat Freelance MSA — 12 000 €',
      en: 'Freelance MSA Contract — €12,000',
    },
    subtitle: {
      fr: 'Refonte Plateforme SaaS • 6 clauses clés',
      en: 'SaaS Platform Redesign • 6 key clauses',
    },
    fileName: 'MSA_Refonte_SaaS_12kEUR.pdf',
    contractType: 'freelance',
    defaultRole: 'freelancer',
    estimatedValue: '12 000 € HT',
    pageCount: 6,
    text: `CONTRAT DE PRESTATION DE SERVICES INFORMATIQUES (MSA)
Entre la société NOVA DIGITAL SAS (le « Client ») et le Prestataire Indépendant (le « Prestataire »).

Article 1 — Objet et Périmètre de la Mission
Le Prestataire s'engage à concevoir, développer et livrer la refonte complète de la plateforme SaaS analytique du Client (architecture Next.js, API REST et tableau de bord temps réel) pour un montant forfaitaire global de 12 000 € HT. Le Prestataire exécutera les ajustements demandés par le Client jusqu'à validation complète en production.

Article 2 — Conditions Financières et Délais de Paiement
Les factures émises par le Prestataire au titre des jalons validés sont payables par virement bancaire à 90 jours fin de mois (Net-90) à compter de la date de réception de la facture par le service comptable du Client, sans versement d'acompte préalable à la signature.

Article 3 — Propriété Intellectuelle
Le Prestataire cède au Client, à titre exclusif, mondial et pour toute la durée légale de protection, l'intégralité des droits de propriété intellectuelle sur les livrables, codes sources, composants et documentations dès leur création, indépendamment du paiement intégral ou partiel des factures correspondantes.

Article 4 — Responsabilité et Garantie
Le Prestataire est soumis à une obligation de résultat sur l'ensemble des livrables. En cas de défaillance, retard ou anomalie technique, la responsabilité du Prestataire est illimitée et garantit le Client contre tous dommages directs et indirects, y compris toute perte d'exploitation, perte de chiffre d'affaires ou atteinte à l'image.

Article 5 — Non-Concurrence et Exclusivité
Le Prestataire s'engage à respecter une obligation de non-concurrence pendant une durée de 18 mois à compter de la fin du contrat, lui faisant interdiction d'intervenir pour tout acteur opérant dans le même secteur d'activité SaaS B2B en France et en Europe, sans contrepartie financière.

Article 6 — Durée et Résiliation
Le Client se réserve le droit de résilier le présent contrat à tout moment, sans préavis et sans indemnité, par simple courrier électronique. Les travaux en cours non réceptionnés ne donneront lieu à aucune facturation.

Article 7 — Confidentialité
Le Prestataire est tenu à une obligation de confidentialité d'une durée illimitée concernant l'ensemble des informations techniques et commerciales échangées dans le cadre de la mission.`,
  },
  {
    id: 'sample-lease-paris',
    title: {
      fr: 'Bail Résidentiel — Extrait 14p',
      en: 'Residential Lease — 14p Excerpt',
    },
    subtitle: {
      fr: 'Appartement Meublé Paris 11e • 1 650 €/mois',
      en: 'Furnished Flat Paris 11th • €1,650/mo',
    },
    fileName: 'Bail_Habitation_Meublee_14p.pdf',
    contractType: 'lease',
    defaultRole: 'tenant',
    estimatedValue: '1 650 € / mois',
    pageCount: 14,
    text: `CONTRAT DE LOCATION MEUBLÉE À USAGE D'HABITATION PRINCIPALE (EXTRAIT)
Bailleur : SCI HAUSSMANN PATRIMOINE — Locataire : M. / Mme le Preneur — Bien situé à Paris 11e (Zone Tendue).

Article 1 — Désignation et Loyer
Le présent bail porte sur un appartement meublé de 42 m² loué moyennant un loyer mensuel principal de 1 520 € hors charges, augmenté d'une provision sur charges de 130 €, soit un total de 1 650 € payable d'avance le 1er de chaque mois.

Article 2 — Durée, Reconduction Tacite et Préavis
Le bail est conclu pour une durée d'un (1) an renouvelable par reconduction tacite. Pour mettre fin au présent contrat, le Locataire devra impérativement respecter un préavis de 3 mois notifié avant la date anniversaire annuelle, y compris s'agissant d'un logement meublé en zone tendue.

Article 3 — Dépôt de Garantie et Retenues
À la signature, le Locataire verse un dépôt de garantie de 3 040 € correspondant à deux mois de loyer hors charges. Lors du départ du Locataire, une retenue forfaitaire de 450 € sera automatiquement effectuée sur le dépôt de garantie pour frais de nettoyage et de remise en état, déduction forfaitaire appliquée sans justificatif ni facture préalable.

Article 4 — Clause Pénale et Rupture Anticipée
Tout retard de paiement du loyer supérieur à cinq (5) jours entraînera de plein droit l'application d'une clause pénale de 15 % du montant impayé. En outre, toute rupture anticipée du bail par le Locataire avant le terme de la période en cours donnera lieu à une pénalité de 2 mois de loyer à titre d'indemnité de relocation.

Article 5 — Entretien et Réparations
Le Locataire prend les lieux en l'état et s'engage à assurer l'ensemble des réparations locatives courantes ainsi que le remplacement des équipements électroménagers en cas d'usure.`,
  },
  {
    id: 'sample-employment-cdi',
    title: {
      fr: 'Offre CDI Tech — 65 000 € brut',
      en: 'Tech CDI Offer — €65,000 gross',
    },
    subtitle: {
      fr: 'Lead Full-Stack Engineer • Startup IA',
      en: 'Lead Full-Stack Engineer • AI Startup',
    },
    fileName: 'Contrat_CDI_Lead_Engineer_65k.pdf',
    contractType: 'employment',
    defaultRole: 'employee',
    estimatedValue: '65 000 € brut/an',
    pageCount: 9,
    text: `CONTRAT DE TRAVAIL À DURÉE INDÉTERMINÉE (CDI) — STATUT CADRE
Entre la société AETHER LABS SAS (l'« Employeur ») et le Salarié, engagé en qualité de Lead Full-Stack Engineer.

Article 1 — Fonctions et Rémunération
Le Salarié percevra une rémunération annuelle brute fixe de 65 000 € versée sur douze (12) mois, assortie d'une période d'essai de quatre (4) mois renouvelable une fois.

Article 2 — Durée du Travail et Forfait-Jours
Compte tenu de son autonomie, le Salarié est soumis à une convention de forfait-jours sur l'année de 218 jours sans suivi horaire ni dispositif formel de contrôle de la charge. Les heures supplémentaires sont non rémunérées et le Salarié s'engage à maintenir une disponibilité permanente lors des mises en production critiques.

Article 3 — Propriété Intellectuelle et Projets Personnels
L'ensemble des logiciels, algorithmes, documentations et créations conçus par le Salarié, y compris toute invention ou code développé hors temps de travail ou dans le cadre de projets personnels sur son matériel personnel, appartient exclusivement et intégralement à l'Employeur dès leur réalisation.

Article 4 — Clause de Non-Concurrence
En cas de rupture du contrat de travail pour quelque motif que ce soit, le Salarié s'interdit d'exercer toute activité salariée ou indépendante pour une entreprise du secteur logiciel ou IA en Union Européenne pendant une durée de 24 mois, cette obligation de non-concurrence s'appliquant sans contrepartie financière spécifique.

Article 5 — Confidentialité Perpétuelle
Le Salarié s'engage à observer une obligation de confidentialité perpétuelle et sans limitation de durée portant sur toutes les méthodes, architectures, clients et données internes de la Société.`,
  },
];
