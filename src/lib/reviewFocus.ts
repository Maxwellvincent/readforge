// Which sections of a StatPearls review matter most at each stage of training.
// The weighting follows USMLE's published content specifications (checked Dec
// 2026): Step 1 is 60-70% applying foundational science and 20-25% diagnosis;
// Step 2 CK is diagnosis, studies, management, prevention and prognosis, with no
// stand-alone foundational science.

export const STAGES = ["M1", "M2", "M3", "M4", "Resident"] as const;
export type Stage = (typeof STAGES)[number];
export const DEFAULT_STAGE: Stage = "M2";
export const isStage = (v: unknown): v is Stage => STAGES.includes(v as Stage);

const SCIENCE =
  /^(etiology|pathophysiology|histopathology|anatomy|anatomy and physiology|embryology|development|physiology|physiologic variants|structure|structure and function|function|blood supply and lymphatics|nerves|muscles|mechanism|mechanism of action|cellular|cellular level|molecular level|fundamentals|toxicokinetics|organ systems involved|etiology and epidemiology)$/i;
const DIAGNOSIS = /^(history and physical|evaluation|clinical significance|related testing|testing|diagnostic tests|normal and critical findings|potential diagnosis)$/i;
const DRUG_SAFETY = /^(adverse effects|contraindications|toxicity|toxicity and adverse effect management)$/i;
const MANAGEMENT = /^(treatment \/ management|differential diagnosis|indications|monitoring|administration|complications|staging)$/i;
const OUTCOMES = /^(prognosis|deterrence and patient education)$/i;
const PRACTICE =
  /^(technique or treatment|postoperative and rehabilitation care|treatment planning|pearls and other issues|enhancing healthcare team outcomes|surgical considerations|key clinical considerations)$/i;

const PLAN: Record<Stage, { groups: RegExp[]; why: string }> = {
  M1: { groups: [SCIENCE], why: "How the body works and what goes wrong. The rest can wait." },
  M2: {
    groups: [SCIENCE, DIAGNOSIS, DRUG_SAFETY],
    why: "Mechanism first, then how it shows up and how it's found. Step 1 is 60-70% foundational science and 20-25% diagnosis.",
  },
  M3: {
    groups: [DIAGNOSIS, MANAGEMENT, DRUG_SAFETY, OUTCOMES],
    why: "Working it up, telling it apart and treating it. Step 2 CK centers on diagnosis and management.",
  },
  M4: {
    groups: [DIAGNOSIS, MANAGEMENT, DRUG_SAFETY, OUTCOMES],
    why: "Working it up, telling it apart and treating it. Step 2 CK centers on diagnosis and management.",
  },
  Resident: { groups: [MANAGEMENT, DRUG_SAFETY, OUTCOMES, PRACTICE], why: "Managing the patient in front of you, and what can go wrong." },
};

export const stageWhy = (stage: Stage) => PLAN[stage].why;

/** The review's sections worth reading first at this stage, in the review's own order. */
export function focusSections(titles: string[], stage: Stage): string[] {
  const hit = titles.filter((t) => PLAN[stage].groups.some((g) => g.test(t.trim())));
  // Unusual reviews may match nothing: start at the beginning.
  return hit.length ? hit : titles.slice(0, 2);
}
