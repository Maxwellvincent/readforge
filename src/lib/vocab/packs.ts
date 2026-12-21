// Word packs: words worth knowing as an adult reader, grad student and clinician.
// Client-safe. Picking a word opens the normal Add flow (roots + your own meaning).

export interface WordPack {
  id: string;
  label: string;
  blurb: string;
  words: string[];
}

const split = (s: string) => s.trim().split(/\s+/).map((w) => w.replace(/_/g, " "));

export const WORD_PACKS: WordPack[] = [
  {
    id: "academic",
    label: "Academic core",
    blurb: "Headwords from the Academic Word List (Coxhead): the words that turn up across university textbooks and papers in every field.",
    words: split(`
      analyze approach assess assume authority available benefit concept consist constitute context contract create
      data define derive distribute economy environment establish estimate evident factor finance formula function
      identify income indicate individual interpret involve issue labor legal legislate major method occur percent
      period policy principle proceed process require research respond role section sector significant similar source
      specific structure theory vary achieve acquire administrate affect appropriate aspect assist category chapter
      commission community complex compute conclude conduct consequence construct consume credit culture design
      distinct element equate evaluate feature final focus impact injure institute invest item journal maintain
      normal obtain participate perceive positive potential previous primary purchase range region regulate relevant
      reside resource restrict secure seek select site strategy survey text tradition transfer alternative circumstance
      comment compensate component consent considerable constant constrain contribute convene coordinate core
      corporate correspond criteria deduce demonstrate document dominate emphasis ensure exclude framework fund
      illustrate immigrate imply initial instance interact justify layer link locate maximize minor negate outcome
      partner philosophy physical proportion publish react register rely remove scheme sequence sex shift specify
      sufficient task technical technique technology valid volume adequate annual apparent approximate attitude
      attribute civil code commit communicate concentrate confer contrast cycle debate despite dimension domestic
      emerge error ethnic goal grant hence hypothesis implement implicate impose integrate internal investigate
      mechanism obvious occupy option output overall parallel parameter phase predict principal prior professional
      project promote regime resolve retain series statistic status stress subsequent sum summary undertake
      ambiguous anticipate arbitrary coherent coincide comprise concurrent controversy differentiate empirical
      inherent intrinsic manipulate notwithstanding paradigm precede presume subordinate thesis whereby albeit
    `),
  },
  {
    id: "grad",
    label: "Grad-level",
    blurb: "Higher-level words common in GRE prep, editorials, journals and serious nonfiction.",
    words: split(`
      abate aberrant abstruse acrimony adulterate aesthetic aggrandize alacrity ameliorate anachronism anomaly
      antipathy apathy appease arcane arduous articulate ascetic assuage audacious austere banal belie bolster
      bombastic burgeon cacophony capricious castigate caustic chicanery circumspect cogent complacent conciliatory
      condone conundrum convoluted corroborate credulous culpable cursory dearth deference delineate deleterious
      demur denigrate deride desiccate diatribe didactic diffident digress discern discord disparate dissemble
      dogmatic eclectic efficacy egregious elicit eloquent elucidate embellish empirical emulate endemic enervate
      ephemeral equanimity equivocal erudite esoteric euphemism exacerbate exculpate exigent extrapolate facetious
      fallacious fastidious fervent fortuitous frugal galvanize garrulous gregarious hackneyed harangue hegemony
      heretical hubris hyperbole iconoclast idiosyncrasy impetuous implacable incipient incongruous inconsequential
      indolent ineffable inexorable ingenuous innocuous insipid intransigent inundate irascible laconic lassitude
      laud lethargic loquacious lucid magnanimous malleable mendacious mercurial meticulous mitigate mollify
      morose nefarious obdurate obfuscate obsequious obstinate obviate onerous opaque opprobrium ostentatious
      paradox paucity pedantic perfidious perfunctory pernicious perspicacious placate plethora polemic pragmatic
      precipitate prescient prevaricate pristine prodigal proliferate propensity prosaic quiescent quixotic
      recalcitrant recondite refute relegate reprobate repudiate rescind reticent reverent sagacious salient
      sanguine scrupulous soporific sporadic spurious stoic substantiate superfluous surreptitious sycophant
      tacit tangential tenacious tenuous torpor tractable transient trite truculent ubiquitous unequivocal
      untenable vacillate venerate veracity verbose vex viable vindicate virulent vitriolic volatile zealous
    `),
  },
  {
    id: "clinical",
    label: "Clinical reading",
    blurb: "Plain-English words that carry a lot of weight in vignettes, case reports and papers.",
    words: split(`
      acute chronic insidious indolent fulminant subacute benign malignant idiopathic iatrogenic nosocomial
      sequela prodrome exacerbation remission relapse refractory recalcitrant intractable palliative prophylaxis
      empiric contraindication indication efficacy adverse sensitivity specificity prevalence incidence morbidity
      mortality prognosis etiology pathognomonic presumptive differential confounder cohort comorbid concomitant
      asymptomatic subclinical prodromal transient intermittent paroxysmal episodic progressive diffuse focal
      unilateral bilateral contralateral ipsilateral proximal distal superficial bounding thready tenuous
      lethargic obtunded stuporous somnolent disoriented diaphoretic afebrile cachectic emaciated malaise
      pruritic erythematous indurated fluctuant tender guarding rebound rigid distended tympanic dull
      productive nonproductive purulent serous sanguineous copious scant spontaneous provoked exertional
      postprandial nocturnal positional pleuritic radiating colicky gnawing burning sharp crushing
      compliance adherence titrate taper wean augment attenuate potentiate antagonize mitigate
      precipitate exacerbate ameliorate alleviate unremarkable notable significant equivocal inconclusive
    `),
  },
];

export const PACK_BY_ID: Record<string, WordPack> = Object.fromEntries(WORD_PACKS.map((p) => [p.id, p]));
