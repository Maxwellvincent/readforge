import type { SpeedText } from "./types";

/**
 * Shown only when no live source answers. They're under MIN_LEVEL_WORDS, so
 * they're practice: they never raise your level.
 */
export const SAMPLE_TEXTS: SpeedText[] = [
  {
    key: "sample:0",
    title: "The Nature of Consciousness",
    level: "graduate",
    source: "Built-in sample",
    text: `Consciousness remains one of the most perplexing phenomena in science and philosophy. Despite remarkable advances in neuroscience, the hard problem of consciousness — why physical processes give rise to subjective experience — continues to challenge researchers. The brain processes information through billions of neurons firing in coordinated patterns, yet somewhere in this electrochemical symphony emerges the felt quality of experience: the redness of red, the sharpness of pain, the warmth of joy. Some philosophers argue that consciousness is an emergent property of sufficiently complex information processing systems. Others maintain that subjective experience is fundamentally irreducible to physical description, no matter how complete our understanding of brain mechanisms becomes. The debate has profound implications not only for philosophy of mind but for artificial intelligence, medicine, and our understanding of what it means to be human. If consciousness can emerge from physical processes, then it may be possible to create artificial consciousness. If it cannot, then something essential about human experience will forever elude computational simulation.`,
    quiz: [
      {
        question: "What do researchers call the 'hard problem' of consciousness?",
        options: [
          "Why the brain has billions of neurons",
          "Why physical processes give rise to subjective experience",
          "How to build artificial intelligence systems",
          "Why emotions are difficult to measure scientifically",
        ],
        correctIndex: 1,
      },
      {
        question: "What does the author suggest would be possible if consciousness emerges from physical processes?",
        options: [
          "Improved understanding of emotions",
          "Better treatments for neurological disease",
          "Creating artificial consciousness",
          "Solving the problem of chronic pain",
        ],
        correctIndex: 2,
      },
      {
        question: "Which of the following is an example of the 'felt quality of experience' mentioned?",
        options: [
          "Neural firing patterns in the cortex",
          "Electrochemical gradients across membranes",
          "The redness of red and the sharpness of pain",
          "Complex information processing algorithms",
        ],
        correctIndex: 2,
      },
      {
        question: "What do philosophers who reject the emergent view of consciousness believe?",
        options: [
          "Consciousness is a product of quantum mechanics",
          "Subjective experience cannot be reduced to physical description",
          "The brain is too simple to generate consciousness",
          "Consciousness exists only in humans",
        ],
        correctIndex: 1,
      },
    ],
  },
  {
    key: "sample:1",
    title: "The Political Economy of Climate",
    level: "college",
    source: "Built-in sample",
    text: `The transition to a low-carbon economy presents both extraordinary opportunities and significant structural challenges. Nations dependent on fossil fuel exports face potentially catastrophic economic disruption as renewable energy costs continue their dramatic decline. However, the assumption that environmental protection and economic development are inherently in tension represents a false dichotomy, one that has increasingly been challenged by empirical evidence. Countries that invested early in clean energy infrastructure have not only reduced emissions but created new industries, generated employment, and improved public health outcomes that translate into measurable economic gains. The distributional consequences of climate policy, however, remain deeply contested. Carbon pricing mechanisms, while economically efficient, can impose disproportionate burdens on lower-income households who spend a larger share of income on energy. This tension between efficiency and equity must be resolved through careful policy design if climate action is to achieve the broad political coalition necessary for implementation at the required scale and speed.`,
    quiz: [
      {
        question: "What does the author call a 'false dichotomy'?",
        options: [
          "The idea that carbon pricing hurts the poor",
          "The assumption that environmental protection and economic growth are inherently opposed",
          "The conflict between national and international climate policy",
          "The debate between solar and wind energy",
        ],
        correctIndex: 1,
      },
      {
        question: "What specific problem does the author identify with carbon pricing?",
        options: [
          "It is too politically unpopular to implement",
          "It does not actually reduce carbon emissions",
          "It can place disproportionate burdens on lower-income households",
          "It only works in highly developed economies",
        ],
        correctIndex: 2,
      },
      {
        question: "What have early clean energy investors gained beyond emissions reductions?",
        options: [
          "Geopolitical dominance over oil-exporting nations",
          "New industries, employment, and improved public health outcomes",
          "Exemptions from international climate agreements",
          "Reduced dependence on nuclear power",
        ],
        correctIndex: 1,
      },
      {
        question: "What does the author say climate action requires to succeed at scale?",
        options: [
          "Technological breakthroughs in energy storage",
          "Mandatory international treaties",
          "A broad political coalition",
          "Carbon taxes set at a global rate",
        ],
        correctIndex: 2,
      },
    ],
  },
  {
    key: "sample:2",
    title: "Narrative and Identity",
    level: "professional",
    source: "Built-in sample",
    text: `The narrative self — the story we construct about who we are — is not a passive reflection of experience but an active, ongoing creation that shapes how we perceive and engage with the world. Philosophers from Aristotle to Paul Ricoeur have argued that identity is fundamentally temporal: we are not static entities but characters in a story that unfolds through time. This narrative understanding of selfhood has important implications for how we approach questions of moral responsibility, authenticity, and personal growth. The stories we tell about ourselves are always selective, always shaped by present concerns projected onto the past and anticipated futures. Memory, far from being a neutral archive, is reconstructive; each act of recall reshapes the remembered event according to current understanding and need. The self is thus not a substance but a process, not a fixed point but a moving center of narrative gravity around which experience coheres and through which meaning is made.`,
    quiz: [
      {
        question: "How does the author describe the narrative self?",
        options: [
          "A passive reflection of lived experience",
          "A biological record stored in long-term memory",
          "An active, ongoing creation that shapes perception",
          "A fixed identity established in childhood",
        ],
        correctIndex: 2,
      },
      {
        question: "Which philosophers does the author cite regarding temporal identity?",
        options: [
          "Plato and Immanuel Kant",
          "Aristotle and Paul Ricoeur",
          "Descartes and David Hume",
          "Nietzsche and Martin Heidegger",
        ],
        correctIndex: 1,
      },
      {
        question: "What does the author say about memory?",
        options: [
          "It is a neutral and reliable archive of the past",
          "It is entirely unreliable and should be distrusted",
          "It is reconstructive — reshaped with each act of recall",
          "It determines future behavior more than conscious thought",
        ],
        correctIndex: 2,
      },
      {
        question: "According to the passage, what is the self?",
        options: [
          "A fixed biological substance located in the brain",
          "A collection of unchanging memories",
          "Not a substance but a process — a moving center of narrative gravity",
          "A static entity that accumulates experience over time",
        ],
        correctIndex: 2,
      },
    ],
  },
];
