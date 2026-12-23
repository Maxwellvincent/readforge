// Conditions named in the USMLE Content Outline, by body system, as StatPearls
// searches. The outline doesn't rank conditions, and neither do we: this is a
// starting pick from each system, not the full list.
export const USMLE_OUTLINE_URL = "https://www.usmle.org/sites/default/files/2022-01/USMLE_Content_Outline_0.pdf";

export const USMLE_TOPICS: { system: string; topics: string[] }[] = [
  { system: "Heart", topics: ["Heart failure", "Atrial fibrillation", "Acute myocardial infarction", "Aortic aneurysm", "Deep vein thrombosis", "Dilated cardiomyopathy", "Peripheral arterial disease", "Essential hypertension"] },
  { system: "Lungs", topics: ["Asthma", "Chronic obstructive pulmonary disease", "Community-acquired pneumonia", "Pulmonary embolism", "Pulmonary hypertension", "Tuberculosis", "Pneumothorax", "Acute respiratory distress syndrome"] },
  { system: "Kidney", topics: ["Acute kidney injury", "Chronic kidney disease", "Nephrotic syndrome", "Poststreptococcal glomerulonephritis", "IgA nephropathy", "Polycystic kidney disease", "Nephrolithiasis", "Pyelonephritis"] },
  { system: "GI and liver", topics: ["Peptic ulcer disease", "Crohn disease", "Ulcerative colitis", "Celiac disease", "Appendicitis", "Cirrhosis", "Acute pancreatitis", "Cholelithiasis"] },
  { system: "Brain and nerves", topics: ["Ischemic stroke", "Multiple sclerosis", "Parkinson disease", "Alzheimer disease", "Migraine", "Guillain-Barre syndrome", "Delirium", "Bell palsy"] },
  { system: "Endocrine", topics: ["Type 1 diabetes", "Type 2 diabetes", "Hypothyroidism", "Graves disease", "Cushing syndrome", "Addison disease", "Hyperparathyroidism", "Pheochromocytoma"] },
  { system: "Blood", topics: ["Sickle cell anemia", "Thalassemia", "Acute myeloid leukemia", "Chronic myeloid leukemia", "Multiple myeloma", "Polycythemia vera", "Immune thrombocytopenia", "Hodgkin lymphoma"] },
  { system: "Immune", topics: ["Anaphylaxis", "Severe combined immunodeficiency", "DiGeorge syndrome", "Chronic granulomatous disease", "Graft versus host disease", "Systemic lupus erythematosus", "Sarcoidosis", "HIV"] },
  { system: "Bones and skin", topics: ["Rheumatoid arthritis", "Osteoarthritis", "Gout", "Osteoporosis", "Ankylosing spondylitis", "Psoriasis", "Atopic dermatitis", "Melanoma"] },
  { system: "Reproductive", topics: ["Preeclampsia", "Ectopic pregnancy", "Placenta previa", "Endometriosis", "Pelvic inflammatory disease", "Cervical cancer", "Benign prostatic hyperplasia", "Testicular torsion"] },
  { system: "Mental health", topics: ["Schizophrenia", "Major depressive disorder", "Bipolar disorder", "Generalized anxiety disorder", "Posttraumatic stress disorder", "Obsessive-compulsive disorder", "Panic disorder", "Anorexia nervosa"] },
  { system: "Whole body", topics: ["Septic shock", "Cystic fibrosis", "Hemochromatosis", "Marfan syndrome", "Down syndrome", "Lyme disease", "Infectious mononucleosis", "Wilson disease"] },
];
