// Original non-medical passages for the Scouter diagnostic.
// Non-medical on purpose: it separates reading skill from medical knowledge.
// Each passage lists its idea units (what a full recall should contain),
// the causal chains, one cue question per unit and recognition questions.

export interface IdeaUnit {
  id: string;
  text: string;
  kind: "main" | "fact" | "cause";
}

export interface CuedQuestion {
  unitId: string;
  question: string;
}

export interface RecognitionQuestion {
  unitId: string;
  question: string;
  choices: string[];
  answer: number; // index into choices
}

export interface DiagnosticPassage {
  id: string;
  title: string;
  source?: { name: string; url: string }; // set for fresh article passages
  domain?: "medical" | "nonmedical"; // built-in passages are non-medical
  text: string;
  ideaUnits: IdeaUnit[];
  chains: string[]; // correct causal pathways, written A → B → C
  cued: CuedQuestion[];
  recognition: RecognitionQuestion[];
}

export const DIAGNOSTIC_PASSAGES: DiagnosticPassage[] = [
  {
    id: "beavers",
    title: "Beavers and drought",
    text: `Ranchers in dry valleys once treated beavers as pests, trapping them to keep streams flowing freely. Ecologists now argue that this was a costly mistake. A beaver dam does not simply block a stream; it slows the water and spreads it sideways across the valley floor. Because the water lingers, more of it soaks into the ground and refills the underground water table. During summer droughts, that stored groundwater seeps slowly back into the stream, so creeks with beavers often keep running after neighbouring creeks have dried up. The spread-out water also creates wet meadows that resist wildfire, because damp vegetation is hard to ignite. When beavers are removed, unmaintained dams eventually burst. The stream then cuts a deep, narrow channel, the water table drops below the reach of plant roots, and the meadow turns to dry scrub. For this reason, some restoration projects now build simple artificial dams to attract beavers back rather than simply releasing animals into degraded streams.`,
    ideaUnits: [
      { id: "u1", kind: "main", text: "Removing beavers was a mistake because their dams store water in the landscape and protect it from drought and fire" },
      { id: "u2", kind: "cause", text: "Dams slow water and spread it across the valley floor" },
      { id: "u3", kind: "cause", text: "Lingering water soaks in and refills the groundwater table" },
      { id: "u4", kind: "cause", text: "Stored groundwater seeps back in summer, so beaver creeks keep flowing in droughts" },
      { id: "u5", kind: "cause", text: "Wet meadows resist wildfire because damp plants don't ignite easily" },
      { id: "u6", kind: "cause", text: "Without beavers, dams burst, the stream cuts a deep channel, the water table drops and the meadow dries out" },
      { id: "u7", kind: "fact", text: "Restoration builds artificial dams to attract beavers instead of only releasing them" },
    ],
    chains: [
      "Dam → water slows and spreads → soaks into ground → water table refills → summer seepage keeps creek flowing",
      "Spread water → wet meadow → damp plants → fire resistance",
      "Beavers removed → dams burst → deep channel cut → water table drops → meadow dries",
    ],
    cued: [
      { unitId: "u1", question: "What is the author's overall point about beavers?" },
      { unitId: "u2", question: "What does a beaver dam do to the water, besides blocking it?" },
      { unitId: "u3", question: "What happens underground because the water lingers?" },
      { unitId: "u4", question: "Why do beaver creeks keep running in a drought?" },
      { unitId: "u5", question: "Why are the meadows harder to burn?" },
      { unitId: "u6", question: "Walk through what happens to the valley after beavers are removed." },
      { unitId: "u7", question: "What do restoration projects do now, and why?" },
    ],
    recognition: [
      {
        unitId: "u3",
        question: "According to the passage, why does a beaver dam raise the water table?",
        choices: [
          "The dam blocks water from flowing downstream to the sea",
          "Slowed, spread-out water has time to soak into the ground",
          "Beavers dig channels that connect the stream to aquifers",
          "The pond reduces evaporation by shading the water",
        ],
        answer: 1,
      },
      {
        unitId: "u6",
        question: "What is the correct order of events after beavers are removed?",
        choices: [
          "Water table drops → dams burst → meadow dries → channel deepens",
          "Meadow dries → fire spreads → dams burst → water table drops",
          "Dams burst → stream cuts a deep channel → water table drops → meadow dries",
          "Channel deepens → dams burst → meadow floods → water table rises",
        ],
        answer: 2,
      },
      {
        unitId: "u5",
        question: "The passage says beaver meadows resist wildfire mainly because:",
        choices: [
          "The dams act as firebreaks",
          "Beavers remove dead wood that would fuel fires",
          "Damp vegetation is hard to ignite",
          "The pond water is used by firefighters",
        ],
        answer: 2,
      },
      {
        unitId: "u7",
        question: "Why do some projects build artificial dams?",
        choices: [
          "To attract beavers back to degraded streams",
          "To replace beavers permanently",
          "To prevent beavers from flooding ranches",
          "To measure how much water beavers store",
        ],
        answer: 0,
      },
    ],
  },
  {
    id: "terraces",
    title: "Rice terraces and landslides",
    text: `On steep mountain slopes in Southeast Asia, farmers have carved rice terraces for more than a thousand years. Each terrace is a flat step held up by a stone or earth wall, and water is passed from the highest terrace to the lowest through small openings in the walls. This arrangement does more than grow rice. Because each step holds a shallow pool, heavy rain is caught and released gradually instead of racing downhill, which reduces erosion. The constant moisture also keeps the soil heavy and compact, binding it to the slope. In recent decades, many young people have left for city jobs, and terraces have been abandoned. Without yearly repairs, small cracks in the walls widen and the water drains away. The dried soil becomes loose, and when the monsoon arrives, the unprotected slope can fail as a landslide that buries the terraces below. Some villages now pay tourists to help with repairs, turning maintenance into a source of income rather than a burden.`,
    ideaUnits: [
      { id: "u1", kind: "main", text: "Terraces protect the slope as well as growing rice, and abandoning them makes landslides more likely" },
      { id: "u2", kind: "fact", text: "Terraces are flat steps held by walls; water passes downward through openings" },
      { id: "u3", kind: "cause", text: "Pools catch heavy rain and release it gradually, reducing erosion" },
      { id: "u4", kind: "cause", text: "Constant moisture keeps soil heavy and compact, binding it to the slope" },
      { id: "u5", kind: "fact", text: "Young people left for cities so terraces were abandoned" },
      { id: "u6", kind: "cause", text: "Without repairs, cracks widen, water drains, soil dries and loosens, and monsoon rain triggers landslides" },
      { id: "u7", kind: "fact", text: "Villages pay tourists to help repair, turning maintenance into income" },
    ],
    chains: [
      "Terrace pools → rain caught → released slowly → less erosion",
      "Constant water → heavy compact soil → bound to slope",
      "Abandonment → no repairs → cracks widen → water drains → soil dries and loosens → monsoon → landslide",
    ],
    cued: [
      { unitId: "u1", question: "What is the passage's main point about the terraces?" },
      { unitId: "u2", question: "How is a terrace built, and how does water move through them?" },
      { unitId: "u3", question: "How do terraces reduce erosion?" },
      { unitId: "u4", question: "What does constant moisture do to the soil?" },
      { unitId: "u5", question: "Why were terraces abandoned?" },
      { unitId: "u6", question: "Walk through how an abandoned terrace leads to a landslide." },
      { unitId: "u7", question: "How are some villages handling repairs?" },
    ],
    recognition: [
      {
        unitId: "u4",
        question: "According to the passage, wet soil helps the slope because it:",
        choices: [
          "Grows deeper-rooted plants",
          "Stays heavy and compact, binding to the slope",
          "Prevents the stone walls from cracking",
          "Absorbs the monsoon rain completely",
        ],
        answer: 1,
      },
      {
        unitId: "u6",
        question: "Which sequence matches the passage?",
        choices: [
          "Monsoon → cracks widen → people leave → landslide",
          "Soil dries → cracks widen → water drains → terraces flood",
          "No repairs → cracks widen → water drains → soil loosens → landslide in monsoon",
          "People leave → rice dies → walls collapse from weight → erosion",
        ],
        answer: 2,
      },
      {
        unitId: "u3",
        question: "How do the terrace pools reduce erosion?",
        choices: [
          "They catch rain and release it gradually",
          "They divert rain into rivers",
          "They keep tourists off the slopes",
          "They evaporate excess water",
        ],
        answer: 0,
      },
      {
        unitId: "u7",
        question: "The tourist program mainly changes repairs from:",
        choices: [
          "A government task to a private one",
          "A burden into a source of income",
          "Yearly work into a one-time job",
          "Stone walls into earth walls",
        ],
        answer: 1,
      },
    ],
  },
  {
    id: "lighthouse",
    title: "Night lights and sea turtles",
    text: `Female sea turtles crawl onto sandy beaches at night to lay their eggs, and about two months later the hatchlings dig out, usually after dark. To find the sea, a hatchling moves toward the brightest horizon. On a natural beach, that is the open ocean, where starlight and moonlight reflect off the water, while the land side is darkened by dunes and vegetation. Coastal development has reversed this pattern. Streetlights, hotels and houses make the land side brighter than the sea, so hatchlings crawl inland. There they are crushed by cars, eaten by predators, or die from exhaustion and dehydration before sunrise. Some towns have responded by requiring shielded, low-mounted lights in amber or red, wavelengths that turtles are less sensitive to. Others restore dunes, which block artificial light from reaching the beach. Studies of beaches that adopted these measures report that far more hatchlings reach the water, even though nothing was done to the nests themselves.`,
    ideaUnits: [
      { id: "u1", kind: "main", text: "Artificial lights misdirect hatchlings inland, and fixing the lighting, not the nests, saves them" },
      { id: "u2", kind: "fact", text: "Hatchlings emerge at night and head toward the brightest horizon" },
      { id: "u3", kind: "cause", text: "On natural beaches the sea is brightest (reflected starlight/moonlight) and land is dark (dunes, plants)" },
      { id: "u4", kind: "cause", text: "Development makes the land brighter, so hatchlings crawl inland" },
      { id: "u5", kind: "fact", text: "Inland they die from cars, predators, exhaustion or dehydration" },
      { id: "u6", kind: "cause", text: "Shielded low amber/red lights help because turtles are less sensitive to those wavelengths" },
      { id: "u7", kind: "cause", text: "Restored dunes block artificial light from the beach" },
    ],
    chains: [
      "Hatchling → seeks brightest horizon → natural beach: sea brightest → reaches water",
      "Development → land brighter than sea → hatchlings go inland → die",
      "Amber/red shielded lights or dunes → less light reaches beach → sea brightest again → more reach water",
    ],
    cued: [
      { unitId: "u1", question: "What is the main point of the passage?" },
      { unitId: "u2", question: "How does a hatchling decide which way to go?" },
      { unitId: "u3", question: "Why does that rule work on a natural beach?" },
      { unitId: "u4", question: "What did coastal development change?" },
      { unitId: "u5", question: "What happens to hatchlings that go inland?" },
      { unitId: "u6", question: "What lighting rules help, and why do they work?" },
      { unitId: "u7", question: "How do dunes help?" },
    ],
    recognition: [
      {
        unitId: "u2",
        question: "Hatchlings find the sea by:",
        choices: [
          "Following the sound of waves",
          "Moving toward the brightest horizon",
          "Sensing the slope of the beach",
          "Following their mother's tracks",
        ],
        answer: 1,
      },
      {
        unitId: "u6",
        question: "Amber or red lights help because:",
        choices: [
          "They are dimmer than white lights",
          "They attract predators away from the beach",
          "Turtles are less sensitive to those wavelengths",
          "They look like moonlight on water",
        ],
        answer: 2,
      },
      {
        unitId: "u1",
        question: "The final sentence mainly shows that:",
        choices: [
          "Nests need better protection",
          "The problem was the lighting, not the nests",
          "Dunes are more effective than lighting rules",
          "Studies of turtles are unreliable",
        ],
        answer: 1,
      },
      {
        unitId: "u3",
        question: "On a natural beach the land side is dark because of:",
        choices: [
          "Dunes and vegetation",
          "The angle of the moon",
          "Cloud cover over land",
          "Wet sand absorbing light",
        ],
        answer: 0,
      },
    ],
  },
];
