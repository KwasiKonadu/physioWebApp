// What a reading taken from the patient directory is for.
export const VITAL_PURPOSES = [
  { value: "ASSESSMENT", label: "Assessment", note: "Filled into the patient's assessment if it is done today." },
  { value: "SESSION", label: "Therapy session", note: "Saved as the starting vitals of the session you choose." },
  { value: "WARD", label: "Ward round", note: "Kept on the patient's record for their stay." },
  { value: "GENERAL", label: "General check", note: "Kept on the patient's record only." },
] as const;

export type VitalPurpose = (typeof VITAL_PURPOSES)[number]["value"];
