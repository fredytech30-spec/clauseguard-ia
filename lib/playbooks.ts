import type { ContractRole, ContractType, Lang, RiskCategory, RiskSeverity } from './types';

export interface PlaybookRule {
  id: string;
  category: RiskCategory;
  contractTypes: ContractType[];
  roles?: ContractRole[];
  severity: RiskSeverity;
  patterns: RegExp[];
  isMissingClause?: boolean;
  absencePatterns?: RegExp[];
  requiredContextPatterns?: RegExp[];
  title: Record<Lang, string>;
  articleRefHint: Record<Lang, string>;
  financialExposure: Record<Lang, string>;
  plainImpact: Record<Lang, string>;
  suggestedRedline: Record<Lang, string>;
}

export const PLAYBOOK_RULES: PlaybookRule[] = [
  // =========================================================================
  // FREELANCE / MSA PLAYBOOK
  // =========================================================================
  {
    id: 'freelance-ip-before-payment',
    category: 'ip',
    contractTypes: ['freelance', 'nda'],
    roles: ['freelancer', 'client'],
    severity: 'CRITICAL',
    patterns: [
      /cession[\s\S]{0,80}propri[ée]t[ée]\s+intellectuelle[\s\S]{0,80}(d[èe]s\s+leur\s+cr[ée]ation|au\s+fur\s+et\s+[àa]\s+mesure|ind[ée]pendamment\s+du\s+paiement|avant\s+paiement)/i,
      /c[èe]de[\s\S]{0,60}droits[\s\S]{0,80}(d[èe]s\s+la\s+cr[ée]ation|d[èe]s\s+leur\s+cr[ée]ation|sans\s+attendre\s+le\s+r[èe]glement)/i,
      /intellectual\s+property[\s\S]{0,80}(upon\s+creation|regardless\s+of\s+payment|prior\s+to\s+payment)/i,
    ],
    title: {
      fr: 'Cession de propriété intellectuelle avant paiement intégral',
      en: 'IP assignment prior to full payment',
    },
    articleRefHint: {
      fr: 'Propriété intellectuelle',
      en: 'Intellectual Property',
    },
    financialExposure: {
      fr: 'Perte totale du levier de recouvrement (100 % du montant du contrat)',
      en: 'Total loss of payment leverage (100% of contract value)',
    },
    plainImpact: {
      fr: 'Le client devient propriétaire de vos livrables et de votre code dès leur création, même s’il ne paie pas vos factures. En cas d’impayé, vous ne pouvez plus bloquer l’exploitation commerciale.',
      en: 'The client owns your deliverables and code upon creation, even if invoices remain unpaid. You lose legal leverage to suspend commercial usage during a payment dispute.',
    },
    suggestedRedline: {
      fr: 'La cession des droits patrimoniaux de propriété intellectuelle sur les livrables spécifiquement développés pour le Client n’interviendra qu’à compter du parfait et intégral encaissement des sommes dues au Prestataire. Les outils, briques génériques et savoir-faire préexistants du Prestataire demeurent sa propriété exclusive.',
      en: 'Assignment of intellectual property rights in the custom deliverables shall take effect solely upon full and cleared payment of all undisputed fees due to the Contractor. Contractor retains sole ownership of all pre-existing tools, libraries, and generic methodologies.',
    },
  },
  {
    id: 'freelance-unlimited-liability',
    category: 'liability',
    contractTypes: ['freelance', 'nda'],
    roles: ['freelancer', 'client'],
    severity: 'CRITICAL',
    patterns: [
      /responsabilit[ée]\s+(est\s+)?illimit[ée]e/i,
      /sans\s+(aucun\s+)?plafond[\s\S]{0,60}(responsabilit[ée]|dommages|indemnisation)/i,
      /garantit[\s\S]{0,60}tous\s+dommages\s+directs\s+et\s+indirects/i,
      /unlimited\s+liability|without\s+(any\s+)?cap\s+on\s+liability|all\s+direct\s+and\s+indirect\s+damages/i,
    ],
    title: {
      fr: 'Responsabilité illimitée et couverture des dommages indirects',
      en: 'Unlimited liability including indirect damages',
    },
    articleRefHint: {
      fr: 'Responsabilité & Garantie',
      en: 'Liability & Indemnification',
    },
    financialExposure: {
      fr: 'Exposition patrimoniale non plafonnée (> 50 000 € potentiel)',
      en: 'Uncapped personal/corporate balance-sheet exposure (> €50,000)',
    },
    plainImpact: {
      fr: 'Un bug ou un retard pourrait vous exposer à indemniser des pertes d’exploitation ou de chiffre d’affaires bien supérieures au montant de la mission, souvent hors couverture RC Pro.',
      en: 'A defect or delay could make you liable for consequential business losses far exceeding the project fee, typically excluded from standard professional indemnity insurance.',
    },
    suggestedRedline: {
      fr: 'La responsabilité globale et cumulée du Prestataire au titre du présent contrat, tous faits générateurs confondus, est strictement plafonnée au montant total HT effectivement encaissé par le Prestataire au cours des douze (12) derniers mois. Sont expressément exclus les dommages indirects, pertes de chiffre d’affaires, pertes de données ou préjudices commerciaux.',
      en: 'The Contractor’s aggregate cumulative liability under this Agreement shall be strictly capped at the total fees actually paid by the Client during the preceding twelve (12) months. Neither party shall be liable for indirect, incidental, or consequential damages, including loss of revenue or data.',
    },
  },
  {
    id: 'freelance-net-60-90-payment',
    category: 'payment',
    contractTypes: ['freelance'],
    roles: ['freelancer', 'client'],
    severity: 'MEDIUM',
    patterns: [
      /(60|90)\s*jours\s*(fin\s+de\s+mois|calendaires|nets)?/i,
      /net[\s-]*(60|90)/i,
      /(soixante|quatre-vingt-dix)\s+jours[\s\S]{0,40}(facture|r[èe]glement|paiement)/i,
    ],
    title: {
      fr: 'Délai de paiement excessif (60 à 90 jours)',
      en: 'Extended payment terms (Net-60 / Net-90)',
    },
    articleRefHint: {
      fr: 'Conditions financières & Paiement',
      en: 'Fees & Payment Terms',
    },
    financialExposure: {
      fr: 'Tension de trésorerie (2 à 3 mois de BFR financés à vos frais)',
      en: 'Cash-flow strain (60–90 days of working capital financed by you)',
    },
    plainImpact: {
      fr: 'Vous avancez votre temps et vos charges sociales pendant plusieurs mois. Au-delà de 60 jours date de facture (ou 45 jours fin de mois), le délai enfreint l’article L.441-10 du Code de commerce français.',
      en: 'You finance the client’s working capital for months. In France, payment terms exceeding 60 days from invoice date breach Commercial Code Art. L.441-10.',
    },
    suggestedRedline: {
      fr: 'Un acompte de 30 % est exigible à la signature. Les factures intermédiaires et de solde sont payables par virement bancaire sous trente (30) jours calendaires à compter de la date d’émission. Tout retard entraîne de plein droit des pénalités égales à 3 fois le taux d’intérêt légal et l’indemnité forfaitaire de recouvrement de 40 €.',
      en: 'A 30% deposit is due upon signature. All subsequent invoices are payable within thirty (30) calendar days from invoice date, with statutory late-payment interest accruing automatically thereafter.',
    },
  },
  {
    id: 'freelance-unpaid-non-compete',
    category: 'compliance',
    contractTypes: ['freelance'],
    roles: ['freelancer'],
    severity: 'CRITICAL',
    patterns: [
      /non[\s-]*concurrence[\s\S]{0,120}(12|18|24|36)\s*mois/i,
      /interdiction[\s\S]{0,80}(concurrent|secteur\s+d['’]activit[ée])/i,
      /exclusivit[ée][\s\S]{0,80}(sans\s+contrepartie|pendant\s+toute\s+la\s+dur[ée]e\s+et)/i,
      /non[\s-]*compete[\s\S]{0,100}(12|18|24)\s*months/i,
    ],
    title: {
      fr: 'Clause de non-concurrence disproportionnée pour un indépendant',
      en: 'Overly broad non-compete clause for a contractor',
    },
    articleRefHint: {
      fr: 'Non-concurrence & Exclusivité',
      en: 'Non-Compete & Exclusivity',
    },
    financialExposure: {
      fr: 'Blocage d’activité estimé à 15 000 € – 60 000 € de manque à gagner',
      en: 'Blocked future revenue estimated at €15,000 – €60,000',
    },
    plainImpact: {
      fr: 'Cette clause vous interdit de travailler avec des acteurs du même secteur pendant une longue période après la mission, sans indemnité compensatrice, ce qui menace directement votre activité d’indépendant.',
      en: 'This clause bars you from serving clients in the same industry long after the engagement ends without compensation, threatening your livelihood as an independent.',
    },
    suggestedRedline: {
      fr: 'Le Prestataire demeure libre d’exercer son activité auprès de tout tiers, y compris dans le même secteur, sous réserve du strict respect de son obligation de confidentialité et de non-sollicitation active des salariés du Client pendant six (6) mois.',
      en: 'The Contractor remains free to provide services to any third party, including within the same industry, subject to strict confidentiality obligations and a six (6) month non-solicitation of Client personnel.',
    },
  },
  {
    id: 'freelance-unilateral-termination',
    category: 'termination',
    contractTypes: ['freelance', 'nda'],
    roles: ['freelancer'],
    severity: 'MEDIUM',
    patterns: [
      /r[ée]silier[\s\S]{0,80}([àa]\s+tout\s+moment|sans\s+pr[ée]avis|de\s+plein\s+droit\s+sans\s+indemnit[ée])/i,
      /r[ée]siliation\s+imm[ée]diate\s+sans\s+indemnit[ée]/i,
      /terminate[\s\S]{0,60}(at\s+any\s+time|for\s+convenience)[\s\S]{0,60}(without\s+notice|without\s+compensation)/i,
    ],
    title: {
      fr: 'Résiliation unilatérale sans préavis ni indemnité',
      en: 'Unilateral termination for convenience without notice',
    },
    articleRefHint: {
      fr: 'Durée & Résiliation',
      en: 'Term & Termination',
    },
    financialExposure: {
      fr: 'Perte sèche du reste à facturer (jusqu’à 70 % du budget prévu)',
      en: 'Sudden loss of remaining booked revenue (up to 70% of budget)',
    },
    plainImpact: {
      fr: 'Le client peut arrêter la mission du jour au lendemain sans préavis ni dédommagement, alors que vous avez bloqué votre planning et refusé d’autres clients.',
      en: 'The client can cancel the engagement overnight with zero notice or compensation after you have reserved capacity and turned away other work.',
    },
    suggestedRedline: {
      fr: 'Toute résiliation pour convenance par le Client nécessite un préavis écrit de quinze (15) jours ouvrés. L’ensemble des prestations réalisées jusqu’à la date effective de fin est dû, majoré d’une indemnité d’immobilisation égale à 30 % du solde restant à facturer.',
      en: 'Termination for convenience by Client requires fifteen (15) business days’ written notice. All work performed up to the termination date shall be paid in full, plus a 30% cancellation fee on the remaining contracted balance.',
    },
  },
  {
    id: 'freelance-missing-kill-fee',
    category: 'termination',
    contractTypes: ['freelance'],
    roles: ['freelancer'],
    severity: 'MEDIUM',
    isMissingClause: true,
    patterns: [],
    absencePatterns: [
      /kill[\s-]*fee/i,
      /indemnit[ée]\s+d['’]annulation/i,
      /indemnit[ée]\s+d['’]immobilisation/i,
      /r[ée]siliation\s+anticip[ée]e[\s\S]{0,60}(20|25|30|40|50)\s*%/i,
      /cancellation\s+fee/i,
    ],
    title: {
      fr: 'Clause manquante : Indemnité d’annulation (Kill-Fee)',
      en: 'Missing Clause: Cancellation / Kill-Fee Protection',
    },
    articleRefHint: {
      fr: 'Clause absente — Résiliation',
      en: 'Missing Clause — Termination',
    },
    financialExposure: {
      fr: 'Jusqu’à 30 % – 50 % de jours réservés non couverts',
      en: 'Up to 30% – 50% of reserved capacity unprotected',
    },
    plainImpact: {
      fr: 'Le contrat ne prévoit aucune indemnité si le projet est annulé ou gelé par le client en cours de route. Votre agenda réservé reste exposé sans filet financier.',
      en: 'The agreement lacks any kill-fee if the client cancels or pauses the project mid-stream, leaving your reserved schedule uncompensated.',
    },
    suggestedRedline: {
      fr: 'En cas d’annulation ou de suspension du projet à l’initiative du Client pour plus de quinze (15) jours, les livrables produits sont facturés au prorata, assortis d’une indemnité forfaitaire de dédit (kill-fee) de 25 % du montant restant dû.',
      en: 'If Client cancels or suspends the project for more than fifteen (15) days, all work completed to date shall be billed pro-rata plus a 25% kill-fee on the remaining balance.',
    },
  },
  {
    id: 'freelance-missing-revision-cap',
    category: 'payment',
    contractTypes: ['freelance'],
    roles: ['freelancer'],
    severity: 'INFO',
    isMissingClause: true,
    patterns: [],
    absencePatterns: [
      /(deux|2|trois|3)\s*(tours|allers-retours|cycles|s[ée]ries)\s+de\s+(r[ée]visions?|modifications?|corrections?)/i,
      /plafond\s+de\s+modifications/i,
      /(two|2|three|3)\s+rounds?\s+of\s+revisions?/i,
    ],
    title: {
      fr: 'Clause manquante : Plafonnement des allers-retours de révision',
      en: 'Missing Clause: Cap on Revision Rounds',
    },
    articleRefHint: {
      fr: 'Clause absente — Recette & Livrables',
      en: 'Missing Clause — Acceptance & Revisions',
    },
    financialExposure: {
      fr: 'Dérive de périmètre (Scope creep : +15 % à +40 % de temps non facturé)',
      en: 'Scope creep risk (+15% to +40% unbilled hours)',
    },
    plainImpact: {
      fr: 'Sans limite explicite sur le nombre de tours de retours inclus dans le forfait, le client peut exiger des modifications itératives indéfiniment avant de valider la recette.',
      en: 'Without an explicit cap on included revision rounds, the client can request endless iterations prior to sign-off.',
    },
    suggestedRedline: {
      fr: 'Le forfait inclut deux (2) cycles de révisions consolidées par livrable. Toute demande supplémentaire ou hors cahier des charges fera l’objet d’un devis complémentaire facturé au TJM de référence.',
      en: 'The fixed fee includes two (2) consolidated revision rounds per deliverable. Any additional changes or out-of-scope requests will be billed separately at the standard daily rate.',
    },
  },

  // =========================================================================
  // LEASE / BAIL PLAYBOOK
  // =========================================================================
  {
    id: 'lease-deposit-forfait-deduction',
    category: 'payment',
    contractTypes: ['lease'],
    roles: ['tenant'],
    severity: 'CRITICAL',
    patterns: [
      /retenue\s+forfaitaire[\s\S]{0,80}(d[ée]p[ôo]t\s+de\s+garantie|nettoyage|remise\s+en\s+[ée]tat)/i,
      /d[ée]duction\s+forfaitaire[\s\S]{0,80}(sans\s+justificatif|sans\s+facture|automatique)/i,
      /forfait[\s\S]{0,60}(d[ée]duit\s+du\s+d[ée]p[ôo]t|retenu\s+sur\s+le\s+d[ée]p[ôo]t)/i,
      /flat[\s-]*rate\s+deduction[\s\S]{0,80}(deposit|cleaning)/i,
    ],
    title: {
      fr: 'Retenue forfaitaire illicite sur le dépôt de garantie',
      en: 'Unlawful flat-rate deduction on security deposit',
    },
    articleRefHint: {
      fr: 'Dépôt de garantie',
      en: 'Security Deposit',
    },
    financialExposure: {
      fr: 'Perte injustifiée de 350 € à 1 500 € à la sortie du logement',
      en: 'Unjustified loss of €350 – €1,500 at move-out',
    },
    plainImpact: {
      fr: 'En droit français (Loi du 6 juillet 1989, art. 22), toute retenue sur le dépôt de garantie doit être justifiée par des devis ou factures correspondant à des dégradations constatées sur l’état des lieux de sortie. Une retenue forfaitaire est réputée non écrite.',
      en: 'Under French tenancy law (Law of 6 July 1989, Art. 22), any deposit deduction must be backed by itemized invoices or quotes matching exit-inventory damages. Flat-rate deductions are unenforceable.',
    },
    suggestedRedline: {
      fr: 'Le dépôt de garantie est restitué dans un délai maximal d’un (1) mois si l’état des lieux de sortie est conforme à l’état des lieux d’entrée (deux mois à défaut). Toute retenue devra être dûment justifiée par des factures ou devis comparatifs, à l’exclusion de toute vétusté normale et de tout forfait.',
      en: 'The security deposit shall be refunded within one (1) month if exit inspection matches entry condition (two months otherwise). Deductions must be strictly evidenced by itemized invoices or quotes, excluding normal wear and tear.',
    },
  },
  {
    id: 'lease-two-month-penalty',
    category: 'compliance',
    contractTypes: ['lease'],
    roles: ['tenant'],
    severity: 'CRITICAL',
    patterns: [
      /p[ée]nalit[ée][\s\S]{0,60}(deux|2)\s*mois\s+de\s+loyer/i,
      /indemnit[ée][\s\S]{0,60}(rupture|r[ée]siliation\s+anticip[ée]e)[\s\S]{0,60}(deux|2)\s*mois/i,
      /clause\s+p[ée]nale[\s\S]{0,60}(10|15|20)\s*%/i,
      /two[\s-]*month[\s\S]{0,40}penalty/i,
    ],
    title: {
      fr: 'Clause pénale abusive (pénalité de 2 mois de loyer / majoration)',
      en: 'Abusive penalty clause (2-month rent penalty / late surcharge)',
    },
    articleRefHint: {
      fr: 'Clause pénale & Retards de loyer',
      en: 'Penalty Clause & Late Payment',
    },
    financialExposure: {
      fr: 'Surcoût illégal estimé à 2 000 € – 4 000 €',
      en: 'Illegal surcharge estimated at €2,000 – €4,000',
    },
    plainImpact: {
      fr: 'L’article 4 de la loi du 6 juillet 1989 interdit expressément les clauses pénales autorisant le bailleur à percevoir des amendes ou pénalités forfaitaires en cas de retard de paiement ou de congé anticipé du locataire.',
      en: 'Article 4 of the 1989 French Housing Act strictly prohibits penalty clauses imposing automatic fines or multi-month penalties on residential tenants.',
    },
    suggestedRedline: {
      fr: 'Supprimer intégralement la clause pénale de deux (2) mois et la majoration forfaitaire. Le locataire peut donner congé à tout moment en respectant le préavis légal sans pénalité ni indemnité de rupture.',
      en: 'Delete the two-month penalty and automatic late surcharge in their entirety. Tenant may terminate the lease at any time upon statutory notice without penalty.',
    },
  },
  {
    id: 'lease-tacit-renewal-notice',
    category: 'termination',
    contractTypes: ['lease'],
    roles: ['tenant'],
    severity: 'MEDIUM',
    patterns: [
      /reconduction\s+tacite[\s\S]{0,120}pr[ée]avis\s+(de\s+)?(trois|3|six|6)\s*mois/i,
      /pr[ée]avis\s+de\s+(trois|3)\s*mois[\s\S]{0,80}(meubl[ée]|zone\s+tendue)/i,
      /tacit\s+renewal[\s\S]{0,80}(90|60)\s*days/i,
    ],
    title: {
      fr: 'Reconduction tacite et préavis locataire rallongé à 3 mois',
      en: 'Tacit renewal with extended 3-month tenant notice',
    },
    articleRefHint: {
      fr: 'Durée, Reconduction & Préavis',
      en: 'Term, Renewal & Notice',
    },
    financialExposure: {
      fr: '2 mois de loyer supplémentaires immobilisés (2 000 € – 3 500 €)',
      en: '2 extra months of locked-in rent (€2,000 – €3,500)',
    },
    plainImpact: {
      fr: 'Pour un logement meublé ou situé en zone tendue, le préavis légal du locataire est d’un (1) mois seulement. Imposer un préavis de 3 mois ou bloquer le départ jusqu’à l’échéance annuelle est contraire à la loi.',
      en: 'For furnished leases or tight-market zones in France, statutory tenant notice is only one (1) month. Requiring 3 months’ notice or locking termination to renewal anniversaries is unlawful.',
    },
    suggestedRedline: {
      fr: 'Conformément à la loi du 6 juillet 1989, le Locataire peut résilier le présent bail à tout moment moyennant un préavis d’un (1) mois notifié par lettre recommandée avec AR, acte d’huissier ou remise en main propre contre récépissé.',
      en: 'In accordance with statutory housing law, Tenant may terminate this lease at any time upon one (1) month’s written notice.',
    },
  },

  // =========================================================================
  // EMPLOYMENT / CDI PLAYBOOK
  // =========================================================================
  {
    id: 'employment-side-project-ip',
    category: 'ip',
    contractTypes: ['employment'],
    roles: ['employee'],
    severity: 'CRITICAL',
    patterns: [
      /(hors\s+temps\s+de\s+travail|en\s+dehors\s+des\s+heures|projets?\s+personnels?)[\s\S]{0,100}(appartien|propri[ée]t[ée]|c[ée]d[ée])/i,
      /toute\s+(invention|cr[ée]ation|code)[\s\S]{0,80}(m[êe]me\s+hors|y\s+compris\s+en\s+dehors)/i,
      /(outside\s+working\s+hours|personal\s+projects)[\s\S]{0,80}(belong|assigned|property\s+of\s+the\s+company)/i,
    ],
    title: {
      fr: 'Capture de propriété intellectuelle sur vos projets personnels',
      en: 'IP capture extending to personal side projects',
    },
    articleRefHint: {
      fr: 'Propriété intellectuelle & Inventions',
      en: 'Intellectual Property & Inventions',
    },
    financialExposure: {
      fr: 'Confiscation potentielle de vos side-projects, SaaS ou contributions open-source',
      en: 'Potential forfeiture of personal side-projects, SaaS, or open-source work',
    },
    plainImpact: {
      fr: 'Cette rédaction donne à l’employeur des droits sur les logiciels ou projets développés sur votre temps libre et votre matériel personnel, même sans lien avec les activités de l’entreprise.',
      en: 'This clause grants the employer rights over software or ventures created on your own time and hardware, even when unrelated to company business.',
    },
    suggestedRedline: {
      fr: 'La cession de droits porte exclusivement sur les créations réalisées dans le cadre des missions confiées au Salarié, pendant le temps de travail ou avec les moyens de l’Entreprise. Les projets personnels développés en dehors du temps de travail, sur matériel personnel et sans concurrence directe avec l’Entreprise demeurent la propriété exclusive du Salarié.',
      en: 'IP assignment applies exclusively to works created within the scope of employment, during working hours, or using Company resources. Personal projects developed outside working hours on personal equipment and non-competing with the Company remain Employee’s sole property.',
    },
  },
  {
    id: 'employment-unpaid-non-compete',
    category: 'compliance',
    contractTypes: ['employment'],
    roles: ['employee'],
    severity: 'CRITICAL',
    patterns: [
      /non[\s-]*concurrence[\s\S]{0,120}(24|vingt-quatre)\s*mois/i,
      /non[\s-]*concurrence[\s\S]{0,120}(sans\s+contrepartie\s+financi[èe]re|sans\s+indemnit[ée])/i,
      /non[\s-]*compete[\s\S]{0,100}(24\s*months|two\s+years|without\s+financial\s+compensation)/i,
    ],
    title: {
      fr: 'Clause de non-concurrence de 24 mois sans contrepartie financière',
      en: 'Unpaid 24-month post-employment non-compete',
    },
    articleRefHint: {
      fr: 'Clause de non-concurrence',
      en: 'Non-Compete Covenant',
    },
    financialExposure: {
      fr: 'Blocage de carrière de 2 ans (équivalent 130 000 € de salaire exposé)',
      en: '2-year career restriction (up to €130,000 in blocked earnings)',
    },
    plainImpact: {
      fr: 'En droit du travail français, une clause de non-concurrence sans contrepartie financière substantielle (généralement 30 % à 50 % du salaire brut mensuel) et limitée dans le temps/l’espace est nulle. La durée de 24 mois est par ailleurs excessive dans la tech.',
      en: 'Under French labor law, a non-compete without meaningful financial compensation (typically 30%–50% of gross monthly salary) and narrow geographic/time scope is void, and 24 months is excessive in tech.',
    },
    suggestedRedline: {
      fr: 'Limiter la durée de non-concurrence à six (6) mois maximum, restreinte aux concurrents directs nommément identifiés, assortie d’une contrepartie financière mensuelle égale à 40 % du salaire brut moyen des douze derniers mois, avec faculté de renonciation par l’employeur dans les 15 jours suivant la notification de rupture.',
      en: 'Limit the non-compete duration to six (6) months maximum, restricted to named direct competitors, paired with monthly compensation equal to 40% of average gross salary, with a 15-day employer waiver window.',
    },
  },
  {
    id: 'employment-forfait-jours-unbounded',
    category: 'compliance',
    contractTypes: ['employment'],
    roles: ['employee'],
    severity: 'MEDIUM',
    patterns: [
      /forfait[\s-]*jours[\s\S]{0,100}(sans\s+suivi|disponibilit[ée]\s+permanente|sans\s+limite\s+horaire)/i,
      /heures\s+suppl[ée]mentaires[\s\S]{0,60}(non\s+r[ée]mun[ée]r[ée]es|exclues)/i,
      /unpaid\s+overtime|permanent\s+availability/i,
    ],
    title: {
      fr: 'Forfait-jours sans dispositif de suivi de la charge ni droit à la déconnexion',
      en: 'Unbounded forfait-jours without workload tracking or disconnect right',
    },
    articleRefHint: {
      fr: 'Durée du travail & Forfait-jours',
      en: 'Working Time & Overtime',
    },
    financialExposure: {
      fr: 'Risque de surcharge non rémunérée (+10 % à +25 % d’heures effectives)',
      en: 'Uncompensated overtime risk (+10% to +25% effective hours)',
    },
    plainImpact: {
      fr: 'Une convention de forfait-jours n’est valable que si elle s’appuie sur un accord collectif prévoyant un suivi régulier de la charge de travail, le respect des repos quotidiens (11h) et hebdomadaires (35h), et le droit à la déconnexion.',
      en: 'A forfait-jours arrangement is only valid when backed by formal workload monitoring, mandatory daily/weekly rest periods, and an explicit right to disconnect.',
    },
    suggestedRedline: {
      fr: 'Le forfait annuel de 218 jours s’exerce dans le strict respect des repos quotidiens (11h consécutives) et hebdomadaires (35h), du droit à la déconnexion en dehors des plages ouvrées, et fait l’objet d’un entretien annuel dédié à la charge de travail.',
      en: 'The annual 218-day forfait strictly respects mandatory daily (11h) and weekly (35h) rest periods, the right to disconnect outside business hours, and an annual workload review.',
    },
  },

  // =========================================================================
  // NDA / GENERAL PLAYBOOK
  // =========================================================================
  {
    id: 'nda-perpetual-confidentiality',
    category: 'confidentiality',
    contractTypes: ['nda', 'freelance', 'employment'],
    severity: 'MEDIUM',
    patterns: [
      /confidentialit[ée][\s\S]{0,80}(dur[ée]e\s+illimit[ée]e|perp[ée]tuelle|sans\s+limitation\s+de\s+dur[ée]e)/i,
      /(perpetual|indefinite)\s+confidentiality/i,
    ],
    title: {
      fr: 'Obligation de confidentialité perpétuelle (durée illimitée)',
      en: 'Perpetual confidentiality obligation (indefinite term)',
    },
    articleRefHint: {
      fr: 'Confidentialité',
      en: 'Confidentiality',
    },
    financialExposure: {
      fr: 'Risque contentieux sans expiration dans le temps',
      en: 'Open-ended compliance liability with no sunset date',
    },
    plainImpact: {
      fr: 'Un engagement de confidentialité sans date de fin vous expose indéfiniment à des réclamations, même lorsque les informations sont devenues obsolètes ou publiques.',
      en: 'An indefinite confidentiality covenant exposes you permanently to claims even after information becomes obsolete or publicly available.',
    },
    suggestedRedline: {
      fr: 'L’obligation de confidentialité demeure en vigueur pendant la durée du contrat et pour une période de trois (3) ans à compter de son expiration, à l’exclusion des informations tombées dans le domaine public ou déjà connues sans faute de la partie réceptrice.',
      en: 'Confidentiality obligations shall survive for three (3) years following termination of this Agreement, excluding information that enters the public domain without breach.',
    },
  },
  {
    id: 'nda-unilateral-asymmetric',
    category: 'confidentiality',
    contractTypes: ['nda'],
    severity: 'MEDIUM',
    patterns: [
      /engagement\s+unilat[ée]ral\s+de\s+confidentialit[ée]/i,
      /seule\s+la\s+partie\s+r[ée]ceptrice[\s\S]{0,80}(tenue|soumise|oblig[ée]e|li[ée]e)/i,
      /one[\s-]*way\s+(?:nda|non[\s-]*disclosure|confidentiality)/i,
      /only\s+the\s+receiving\s+party[\s\S]{0,80}(bound|obligated|liable|restricted)/i,
    ],
    title: {
      fr: 'NDA unilatéral asymétrique (protection à sens unique)',
      en: 'Asymmetric one-way NDA (unilateral confidentiality duty)',
    },
    articleRefHint: {
      fr: 'Réciprocité & Confidentialité',
      en: 'Mutuality & Confidentiality',
    },
    financialExposure: {
      fr: 'Vos propres informations commerciales et techniques restent exposées sans protection',
      en: 'Your own proprietary disclosures remain unprotected during negotiations',
    },
    plainImpact: {
      fr: 'L’accord ne protège que les informations transmises par votre interlocuteur. Vos propres éléments partagés durant les discussions (prix, architecture, roadmap) peuvent être réutilisés librement.',
      en: 'This agreement only protects disclosures made by the counterparty. Any architecture, pricing, or roadmap details you share remain unprotected.',
    },
    suggestedRedline: {
      fr: 'Les obligations de confidentialité stipulées au présent accord sont strictement réciproques : chaque Partie s’engage, tant en qualité de Partie Divulgatrice que de Partie Réceptrice, à protéger les Informations Confidentielles de l’autre Partie avec le même degré de diligence.',
      en: 'All confidentiality obligations hereunder shall be strictly mutual: each Party acting as Receiving Party shall protect the Confidential Information of the Disclosing Party with at least reasonable care.',
    },
  },
  {
    id: 'nda-missing-carveouts',
    category: 'confidentiality',
    contractTypes: ['nda'],
    severity: 'MEDIUM',
    isMissingClause: true,
    patterns: [],
    absencePatterns: [
      /domaine\s+public|d[ée]j[àa]\s+connue|d[ée]veloppement\s+ind[ée]pendant|r[ée]quisition\s+judiciaire|autorit[ée]\s+comp[ée]tente/i,
      /public\s+domain|publicly\s+available|already\s+known|independently\s+developed|required\s+by\s+law/i,
    ],
    title: {
      fr: 'Clause manquante : Exclusions standards (domaine public, développement indépendant)',
      en: 'Missing Clause: Standard NDA Carve-Outs (public domain, independent work)',
    },
    articleRefHint: {
      fr: 'Clause absente — Exclusions de confidentialité',
      en: 'Missing Clause — Confidentiality Exclusions',
    },
    financialExposure: {
      fr: 'Risque d’infraction involontaire sur des informations publiques ou déjà connues',
      en: 'Liability exposure for using public or independently developed information',
    },
    plainImpact: {
      fr: 'Sans exceptions usuelles (informations publiques, connues antérieurement, développées indépendamment ou requises par la loi), vous pourriez être tenu responsable de la divulgation d’éléments pourtant publics.',
      en: 'Without standard carve-outs for public-domain facts, prior knowledge, independent development, or legal compulsion, routine business operations may trigger a technical breach.',
    },
    suggestedRedline: {
      fr: 'Ne sont pas considérées comme Informations Confidentielles les informations : (i) tombées dans le domaine public sans faute de la Partie Réceptrice ; (ii) légitimement connues avant leur communication ; (iii) développées de manière indépendante sans utilisation des Informations Confidentielles ; ou (iv) divulguées sur injonction légale ou judiciaire après notification préalable.',
      en: 'Confidential Information excludes information that: (i) becomes publicly available without breach; (ii) was lawfully known prior to disclosure; (iii) is independently developed without reference to Disclosing Party’s information; or (iv) is required to be disclosed by law or court order upon prompt prior notice.',
    },
  },
  {
    id: 'nda-liquidated-damages-penalty',
    category: 'liability',
    contractTypes: ['nda'],
    severity: 'CRITICAL',
    patterns: [
      /(clause\s+p[ée]nale|indemnit[ée]\s+forfaitaire|p[ée]nalit[ée]\s+forfaitaire)[\s\S]{0,90}(\d[\d\s.,]*\s*(?:€|eur|euros|\$|usd))/i,
      /liquidated\s+damages[\s\S]{0,90}(?:\$|€|usd|eur)?\s*\d[\d,.]*/i,
      /par\s+manquement\s+constat[ée][\s\S]{0,70}(sans\s+avoir\s+[àa]\s+prouver|de\s+plein\s+droit)/i,
    ],
    title: {
      fr: 'Clause pénale forfaitaire automatique (Liquidated Damages)',
      en: 'Automatic lump-sum liquidated damages penalty in NDA',
    },
    articleRefHint: {
      fr: 'Sanctions & Clause pénale',
      en: 'Remedies & Liquidated Damages',
    },
    financialExposure: {
      fr: 'Pénalité forfaitaire immédiate de 25 000 € à 150 000 € par manquement allégué',
      en: 'Immediate lump-sum penalty of €25,000 – €150,000 per alleged breach',
    },
    plainImpact: {
      fr: 'Cette clause permet à l’autre partie de réclamer une somme forfaitaire élevée à chaque manquement présumé, même mineur et sans avoir à démontrer l’existence ni l’ampleur d’un préjudice réel.',
      en: 'This clause enables the counterparty to demand a hefty fixed penalty per alleged breach without proving actual financial harm or causation.',
    },
    suggestedRedline: {
      fr: 'Supprimer toute clause pénale ou indemnité forfaitaire automatique. En cas de manquement prouvé aux obligations de confidentialité, la responsabilité de la Partie défaillante sera limitée à la réparation des seuls dommages directs et prévisibles dûment justifiés, à l’exclusion de tout dommage indirect.',
      en: 'Delete any automatic liquidated damages or fixed penalty clause. Remedies for a proven breach shall be limited to documented direct damages awarded by a competent court and appropriate equitable relief.',
    },
  },
  {
    id: 'nda-residuals-or-non-compete',
    category: 'compliance',
    contractTypes: ['nda'],
    severity: 'MEDIUM',
    patterns: [
      /informations?\s+r[ée]siduelles?[\s\S]{0,80}(?:libre\s+d['’]utiliser|librement\s+(?:utilis[ée]es?|exploit[ée]es?)|(?:utilis[ée]es?|exploit[ée]es?)\s+sans\s+restriction|exploiter)/i,
      /residual\s+(?:knowledge|information|ideas)[\s\S]{0,80}(free\s+to\s+use|without\s+restriction)/i,
      /s['’]interdit\s+de\s+(?:d[ée]velopper|commercialiser)[\s\S]{0,80}(similaire|concurrent)/i,
      /prohibited\s+from\s+developing[\s\S]{0,80}(similar|competing)/i,
    ],
    title: {
      fr: 'Restriction concurrentielle ou clause d’informations résiduelles dissimulée',
      en: 'Disguised non-compete or sweeping residuals clause in NDA',
    },
    articleRefHint: {
      fr: 'Non-concurrence & Usage résiduel',
      en: 'Residuals & Competitive Restrictions',
    },
    financialExposure: {
      fr: 'Blocage de roadmap produit ou fuite de savoir-faire mémorisé',
      en: 'Product roadmap restriction or uncompensated know-how leakage',
    },
    plainImpact: {
      fr: 'Un NDA ne doit ni vous interdire de développer des produits concurrents de façon indépendante, ni autoriser le destinataire à réutiliser librement vos concepts « mémorisés » (residuals).',
      en: 'An NDA should neither bar independent competing product development nor grant a free license over ideas retained in unaided memory (residuals).',
    },
    suggestedRedline: {
      fr: 'Le présent accord n’emporte aucune cession ou licence de propriété intellectuelle, ni aucune interdiction de développer de façon indépendante des produits ou services similaires sans recours aux Informations Confidentielles. Aucune clause d’utilisation libre des informations résiduelles n’est accordée.',
      en: 'This Agreement grants no IP license or residuals right, and does not restrict either Party from independently developing competing products without using Confidential Information.',
    },
  },

  // =========================================================================
  // SAAS VENDOR / CLIENT BUYER PLAYBOOK
  // =========================================================================
  {
    id: 'saas-tacit-auto-renewal',
    category: 'termination',
    contractTypes: ['freelance'],
    roles: ['client'],
    severity: 'MEDIUM',
    patterns: [
      /reconduction\s+tacite[\s\S]{0,120}(pr[ée]avis|d[ée]lai)[\s\S]{0,40}(60|90|soixante|quatre-vingt-dix|trois\s+mois|deux\s+mois)/i,
      /auto(?:matic(?:ally)?)?[\s-]*renew(?:al|s)?[\s\S]{0,120}(30|60|90)\s*days?\s*(?:prior|notice|before)/i,
      /tacit\s+renewal[\s\S]{0,100}(notice|prior)/i,
    ],
    title: {
      fr: 'Reconduction tacite SaaS avec préavis de résiliation contraignant',
      en: 'SaaS automatic renewal with rigid non-renewal notice window',
    },
    articleRefHint: {
      fr: 'Durée & Reconduction tacite',
      en: 'Term & Auto-Renewal',
    },
    financialExposure: {
      fr: 'Réengagement forcé de 12 mois supplémentaires (100 % de l’abonnement annuel)',
      en: 'Forced 12-month subscription lock-in (100% of annual fee)',
    },
    plainImpact: {
      fr: 'Si vous manquez la fenêtre de préavis (souvent 60 ou 90 jours avant l’échéance), l’abonnement SaaS est automatiquement reconduit pour une année entière sans possibilité d’annulation anticipée.',
      en: 'Missing the rigid opt-out notice window (often 60–90 days pre-expiration) locks your company into a full additional year of subscription fees.',
    },
    suggestedRedline: {
      fr: 'À l’issue de la période initiale, le contrat ne se renouvellera que par accord exprès des Parties ou avec un préavis de non-renouvellement réduit à trente (30) jours avant l’échéance, précédé d’un rappel écrit du Fournisseur au moins quarante-cinq (45) jours avant la date limite.',
      en: 'Following the initial term, any renewal shall require mutual written confirmation or allow Customer to opt out upon thirty (30) days’ written notice prior to expiration, with Vendor sending a reminder notice at least forty-five (45) days prior.',
    },
  },
  {
    id: 'saas-unilateral-price-hike',
    category: 'payment',
    contractTypes: ['freelance'],
    roles: ['client'],
    severity: 'MEDIUM',
    patterns: [
      /(?:modifier|augmenter|r[ée]viser)\s+(?:unilat[ée]ralement\s+)?(?:ses\s+)?tarifs?[\s\S]{0,80}([àa]\s+sa\s+seule\s+discr[ée]tion|sans\s+plafond|tout\s+moment)/i,
      /(?:increase|modify|adjust)\s+(?:the\s+)?(?:fees|pricing|rates)[\s\S]{0,80}(?:sole\s+discretion|at\s+any\s+time|without\s+cap)/i,
    ],
    title: {
      fr: 'Hausse tarifaire unilatérale et non plafonnée du fournisseur SaaS',
      en: 'Uncapped unilateral SaaS vendor price increase',
    },
    articleRefHint: {
      fr: 'Tarifs & Révision de prix',
      en: 'Fees & Price Adjustments',
    },
    financialExposure: {
      fr: 'Inflation budgétaire imprévisible (+15 % à +40 % au renouvellement)',
      en: 'Unbudgeted renewal cost escalation (+15% to +40%)',
    },
    plainImpact: {
      fr: 'Le fournisseur peut augmenter ses tarifs sans plafond ni préavis suffisant lors du renouvellement, alors que le coût de migration de vos données vous rend captif.',
      en: 'The vendor can raise subscription fees without a contractual cap at renewal once switching costs make migration difficult.',
    },
    suggestedRedline: {
      fr: 'Les tarifs sont fermes pendant la période initiale. Toute révision annuelle au renouvellement est strictement plafonnée à l’évolution de l’indice Syntec (ou 3 % maximum par an) et notifiée par écrit au moins soixante (60) jours avant l’échéance, ouvrant droit à résiliation sans frais.',
      en: 'Fees are fixed during the initial term. Any annual renewal increase is strictly capped at CPI or 3% maximum per year upon sixty (60) days’ prior written notice, failing which Customer may terminate without penalty.',
    },
  },
  {
    id: 'saas-vendor-asymmetric-liability-cap',
    category: 'liability',
    contractTypes: ['freelance'],
    roles: ['client'],
    severity: 'CRITICAL',
    patterns: [
      /fournisseur[\s\S]{0,80}(?:en\s+aucun\s+cas\s+responsable|plafonn[ée]e?\s+[àa]\s+(?:1|un|3|trois)\s+mois)/i,
      /(?:provider|vendor)[\s\S]{0,80}(?:in\s+no\s+event\s+liable|capped\s+at\s+(?:1|one|3|three)\s+month|aggregate\s+liability\s+shall\s+not\s+exceed\s+(?:\$|€)?\s*(?:100|500|1\s*000))/i,
      /service\s+est\s+fourni\s+[«"]?en\s+l['’][ée]tat[»"]?[\s\S]{0,60}sans\s+aucune\s+garantie/i,
      /provided\s+["“]?as[\s-]*is["”]?\s+without\s+warranty\s+of\s+any\s+kind/i,
    ],
    title: {
      fr: 'Plafond de responsabilité dérisoire ou clause « en l’état » du fournisseur SaaS',
      en: 'Symbolic SaaS vendor liability cap or "as-is" warranty disclaimer',
    },
    articleRefHint: {
      fr: 'Responsabilité & Garanties SaaS',
      en: 'Vendor Liability & Warranties',
    },
    financialExposure: {
      fr: 'Perte financière non indemnisée en cas de panne critique ou fuite de données',
      en: 'Uncompensated outage or data-breach losses beyond nominal fee cap',
    },
    plainImpact: {
      fr: 'Le fournisseur limite sa responsabilité à 1–3 mois d’abonnement (ou décline toute garantie), vous laissant supporter l’essentiel du préjudice en cas d’indisponibilité majeure ou de faille de sécurité.',
      en: 'The vendor caps liability at 1–3 months of fees or disclaims all warranties, shifting major outage and security-breach risk onto your organization.',
    },
    suggestedRedline: {
      fr: 'La responsabilité cumulée de chaque Partie est plafonnée aux redevances payées au cours des douze (12) derniers mois, ce plafond étant exclu pour les manquements à la confidentialité, la contrefaçon de PI et les violations de données personnelles imputables au Fournisseur.',
      en: 'Each Party’s aggregate liability shall be capped at twelve (12) months of fees paid, excluding breaches of confidentiality, third-party IP indemnification, and Vendor-caused data breaches.',
    },
  },
  {
    id: 'saas-missing-reversibility',
    category: 'compliance',
    contractTypes: ['freelance'],
    roles: ['client'],
    severity: 'CRITICAL',
    isMissingClause: true,
    requiredContextPatterns: [
      /\bsaas\b|plateforme\s+cloud|abonnement\s+(?:logiciel|saas)|h[ée]bergement|cloud\s+service|software\s+subscription/i,
    ],
    patterns: [],
    absencePatterns: [
      /r[ée]versibilit[ée]|restitution\s+des\s+donn[ée]es|export\s+(?:des\s+donn[ée]es|complet)/i,
      /reversibility|data\s+retrieval|transition\s+assistance|export\s+all\s+customer\s+data/i,
    ],
    title: {
      fr: 'Clause manquante : Réversibilité et restitution des données en fin de contrat',
      en: 'Missing Clause: SaaS Data Reversibility & Exit Assistance',
    },
    articleRefHint: {
      fr: 'Clause absente — Réversibilité & Sortie',
      en: 'Missing Clause — Reversibility & Exit',
    },
    financialExposure: {
      fr: 'Risque de verrouillage fournisseur (Vendor Lock-In) et perte d’historique',
      en: 'Severe vendor lock-in and operational data loss upon exit',
    },
    plainImpact: {
      fr: 'Sans engagement de réversibilité, le fournisseur n’est pas tenu de vous restituer vos données dans un format structuré exploitable (JSON/CSV/SQL) ni de maintenir l’accès en lecture pendant la migration.',
      en: 'Without a reversibility covenant, the vendor is not obligated to export your data in an open machine-readable format or assist migration upon termination.',
    },
    suggestedRedline: {
      fr: 'À l’expiration ou résiliation du contrat pour quelque cause que ce soit, le Fournisseur s’engage à restituer l’intégralité des Données Client sous trente (30) jours dans un format standard structuré (JSON, CSV ou SQL), sans frais supplémentaires, et à fournir une assistance de réversibilité pendant soixante (60) jours avant suppression certifiée.',
      en: 'Upon expiration or termination for any reason, Vendor shall make all Customer Data available for export in open machine-readable formats (JSON, CSV, SQL) at no extra cost and provide sixty (60) days of transition assistance prior to certified deletion.',
    },
  },
  {
    id: 'saas-missing-sla-credits',
    category: 'liability',
    contractTypes: ['freelance'],
    roles: ['client'],
    severity: 'MEDIUM',
    isMissingClause: true,
    requiredContextPatterns: [
      /\bsaas\b|plateforme\s+cloud|abonnement\s+(?:logiciel|saas)|h[ée]bergement|cloud\s+service|software\s+subscription/i,
    ],
    patterns: [],
    absencePatterns: [
      /\bsla\b|service\s+level|taux\s+de\s+disponibilit[ée]|99[.,]\d+\s*%|uptime\s+guarantee|cr[ée]dits?\s+de\s+service/i,
    ],
    title: {
      fr: 'Clause manquante : Engagement de disponibilité (SLA 99,9 %) et pénalités',
      en: 'Missing Clause: Uptime SLA Commitment (99.9%) & Service Credits',
    },
    articleRefHint: {
      fr: 'Clause absente — Niveaux de service (SLA)',
      en: 'Missing Clause — Service Level Agreement',
    },
    financialExposure: {
      fr: 'Aucun recours financier ni droit de sortie en cas de pannes répétées',
      en: 'No service-credit remedy or exit right during chronic outages',
    },
    plainImpact: {
      fr: 'Le contrat ne fixe aucun taux de disponibilité garanti ni délai d’intervention sur incident critique (P1). En cas de coupure prolongée, vous restez tenu de payer l’intégralité de l’abonnement.',
      en: 'The agreement specifies no guaranteed uptime percentage or P1 incident response SLA, leaving you paying full fees during prolonged outages.',
    },
    suggestedRedline: {
      fr: 'Le Fournisseur garantit une disponibilité mensuelle minimale de la plateforme de 99,9 % (hors maintenance programmée notifiée 72h à l’avance) et un temps de réponse P1 inférieur à 2 heures. Tout manquement ouvre droit à des crédits de service progressifs (jusqu’à 25 % de la redevance mensuelle) et à une résiliation sans frais après 3 mois consécutifs sous 99,0 %.',
      en: 'Vendor guarantees at least 99.9% monthly uptime (excluding scheduled maintenance with 72h notice) and P1 response under 2 hours, backed by tiered service credits up to 25% of monthly fees and penalty-free termination after 3 consecutive months below 99.0%.',
    },
  },
  {
    id: 'saas-missing-dpa-gdpr',
    category: 'compliance',
    contractTypes: ['freelance'],
    roles: ['client'],
    severity: 'MEDIUM',
    isMissingClause: true,
    requiredContextPatterns: [
      /\bsaas\b|plateforme\s+cloud|abonnement\s+(?:logiciel|saas)|h[ée]bergement|cloud\s+service|software\s+subscription/i,
    ],
    patterns: [],
    absencePatterns: [
      /\brgpd\b|\bgdpr\b|\bdpa\b|data\s+processing\s+(?:agreement|addendum)|traitement\s+des\s+donn[ée]es\s+personnelles|article\s+28/i,
    ],
    title: {
      fr: 'Clause manquante : Annexe RGPD (DPA Art. 28) & encadrement des sous-traitants',
      en: 'Missing Clause: GDPR Data Processing Addendum (DPA) & Sub-Processors',
    },
    articleRefHint: {
      fr: 'Clause absente — Protection des données (RGPD)',
      en: 'Missing Clause — Data Protection (GDPR)',
    },
    financialExposure: {
      fr: 'Non-conformité RGPD (exposition sanctions CNIL / responsabilité solidaire)',
      en: 'Regulatory non-compliance risk under GDPR Art. 28',
    },
    plainImpact: {
      fr: 'En tant que responsable de traitement (client SaaS), l’article 28 du RGPD vous impose d’encadrer contractuellement le sous-traitant (localisation UE, notification de faille sous 48h, liste des sous-traitants ultérieurs).',
      en: 'As a data controller buying SaaS, GDPR Art. 28 requires a binding DPA covering EU data residency, 48h breach notification, and sub-processor approval.',
    },
    suggestedRedline: {
      fr: 'Les Parties annexent un Accord de Traitement des Données (DPA) conforme à l’article 28 du RGPD garantissant l’hébergement des données au sein de l’EEE, la notification de toute violation sous 48 heures et un droit d’opposition préalable de 30 jours avant tout nouveau sous-traitant ultérieur.',
      en: 'The Parties incorporate a GDPR Art. 28 Data Processing Addendum ensuring EEA data residency, 48-hour security-breach notification, and 30 days’ prior written notice with objection rights for any new sub-processor.',
    },
  },
];
