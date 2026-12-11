export type ToothNumberingSystem = "FDI" | "UNIVERSAL";

export type ToothCondition =
  | "HEALTHY"
  | "CARIES"
  | "FILLED"
  | "CROWN"
  | "ROOT_CANAL"
  | "EXTRACTED"
  | "MISSING"
  | "IMPLANT"
  | "BRIDGE"
  | "FRACTURED"
  | "IMPACT_TOOTH";

export type ToothSurface = "M" | "D" | "O" | "I" | "B" | "L";

export interface ToothDefinition {
  fdi: string;
  universal: string;
  name: string;
  arch: "UPPER" | "LOWER";
  quadrant: 1 | 2 | 3 | 4;
  type: "MOLAR" | "PREMOLAR" | "CANINE" | "INCISOR";
}

export const TOOTH_SURFACES: { code: ToothSurface; label: string }[] = [
  { code: "M", label: "Mesial" },
  { code: "O", label: "Occlusal" },
  { code: "D", label: "Distal" },
  { code: "B", label: "Buccal / Facial" },
  { code: "L", label: "Lingual / Palatal" },
  { code: "I", label: "Incisal" },
];

export const TOOTH_CONDITIONS: Record<
  ToothCondition,
  { label: string; shortLabel: string; badgeClass: string; fillClass: string }
> = {
  HEALTHY: {
    label: "Healthy",
    shortLabel: "OK",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
    fillClass: "bg-white border-slate-300 text-slate-700 hover:border-teal-500",
  },
  CARIES: {
    label: "Caries / Decay",
    shortLabel: "CAR",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
    fillClass: "bg-rose-50 border-rose-400 text-rose-800",
  },
  FILLED: {
    label: "Restored / Filled",
    shortLabel: "FIL",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
    fillClass: "bg-sky-50 border-sky-400 text-sky-800",
  },
  CROWN: {
    label: "Crown",
    shortLabel: "CRN",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    fillClass: "bg-amber-50 border-amber-400 text-amber-900",
  },
  ROOT_CANAL: {
    label: "Root Canal (RCT)",
    shortLabel: "RCT",
    badgeClass: "bg-violet-50 text-violet-700 border-violet-200",
    fillClass: "bg-violet-50 border-violet-400 text-violet-800",
  },
  EXTRACTED: {
    label: "Extracted",
    shortLabel: "EXT",
    badgeClass: "bg-slate-200 text-slate-600 border-slate-300",
    fillClass: "bg-slate-100 border-slate-300 text-slate-400 line-through",
  },
  MISSING: {
    label: "Missing",
    shortLabel: "MIS",
    badgeClass: "bg-slate-100 text-slate-500 border-slate-200",
    fillClass: "bg-slate-50 border-dashed border-slate-300 text-slate-400",
  },
  IMPLANT: {
    label: "Dental Implant",
    shortLabel: "IMP",
    badgeClass: "bg-teal-50 text-teal-800 border-teal-200",
    fillClass: "bg-teal-50 border-teal-500 text-teal-900",
  },
  BRIDGE: {
    label: "Bridge Abutment/Pontic",
    shortLabel: "BRG",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
    fillClass: "bg-indigo-50 border-indigo-400 text-indigo-800",
  },
  FRACTURED: {
    label: "Fractured",
    shortLabel: "FRX",
    badgeClass: "bg-orange-50 text-orange-800 border-orange-200",
    fillClass: "bg-orange-50 border-orange-400 text-orange-900",
  },
  IMPACT_TOOTH: {
    label: "Impacted",
    shortLabel: "IMP-T",
    badgeClass: "bg-yellow-50 text-yellow-800 border-yellow-200",
    fillClass: "bg-yellow-50 border-yellow-400 text-yellow-900",
  },
};

// Ordered left-to-right from clinician's perspective:
// Upper Right (18..11) | Upper Left (21..28)
// Lower Right (48..41) | Lower Left (31..38)
export const ADULT_TEETH: ToothDefinition[] = [
  // Quadrant 1 (Upper Right)
  { fdi: "18", universal: "1", name: "Upper Right Third Molar", arch: "UPPER", quadrant: 1, type: "MOLAR" },
  { fdi: "17", universal: "2", name: "Upper Right Second Molar", arch: "UPPER", quadrant: 1, type: "MOLAR" },
  { fdi: "16", universal: "3", name: "Upper Right First Molar", arch: "UPPER", quadrant: 1, type: "MOLAR" },
  { fdi: "15", universal: "4", name: "Upper Right Second Premolar", arch: "UPPER", quadrant: 1, type: "PREMOLAR" },
  { fdi: "14", universal: "5", name: "Upper Right First Premolar", arch: "UPPER", quadrant: 1, type: "PREMOLAR" },
  { fdi: "13", universal: "6", name: "Upper Right Canine", arch: "UPPER", quadrant: 1, type: "CANINE" },
  { fdi: "12", universal: "7", name: "Upper Right Lateral Incisor", arch: "UPPER", quadrant: 1, type: "INCISOR" },
  { fdi: "11", universal: "8", name: "Upper Right Central Incisor", arch: "UPPER", quadrant: 1, type: "INCISOR" },
  // Quadrant 2 (Upper Left)
  { fdi: "21", universal: "9", name: "Upper Left Central Incisor", arch: "UPPER", quadrant: 2, type: "INCISOR" },
  { fdi: "22", universal: "10", name: "Upper Left Lateral Incisor", arch: "UPPER", quadrant: 2, type: "INCISOR" },
  { fdi: "23", universal: "11", name: "Upper Left Canine", arch: "UPPER", quadrant: 2, type: "CANINE" },
  { fdi: "24", universal: "12", name: "Upper Left First Premolar", arch: "UPPER", quadrant: 2, type: "PREMOLAR" },
  { fdi: "25", universal: "13", name: "Upper Left Second Premolar", arch: "UPPER", quadrant: 2, type: "PREMOLAR" },
  { fdi: "26", universal: "14", name: "Upper Left First Molar", arch: "UPPER", quadrant: 2, type: "MOLAR" },
  { fdi: "27", universal: "15", name: "Upper Left Second Molar", arch: "UPPER", quadrant: 2, type: "MOLAR" },
  { fdi: "28", universal: "16", name: "Upper Left Third Molar", arch: "UPPER", quadrant: 2, type: "MOLAR" },
  // Quadrant 4 (Lower Right)
  { fdi: "48", universal: "32", name: "Lower Right Third Molar", arch: "LOWER", quadrant: 4, type: "MOLAR" },
  { fdi: "47", universal: "31", name: "Lower Right Second Molar", arch: "LOWER", quadrant: 4, type: "MOLAR" },
  { fdi: "46", universal: "30", name: "Lower Right First Molar", arch: "LOWER", quadrant: 4, type: "MOLAR" },
  { fdi: "45", universal: "29", name: "Lower Right Second Premolar", arch: "LOWER", quadrant: 4, type: "PREMOLAR" },
  { fdi: "44", universal: "28", name: "Lower Right First Premolar", arch: "LOWER", quadrant: 4, type: "PREMOLAR" },
  { fdi: "43", universal: "27", name: "Lower Right Canine", arch: "LOWER", quadrant: 4, type: "CANINE" },
  { fdi: "42", universal: "26", name: "Lower Right Lateral Incisor", arch: "LOWER", quadrant: 4, type: "INCISOR" },
  { fdi: "41", universal: "25", name: "Lower Right Central Incisor", arch: "LOWER", quadrant: 4, type: "INCISOR" },
  // Quadrant 3 (Lower Left)
  { fdi: "31", universal: "24", name: "Lower Left Central Incisor", arch: "LOWER", quadrant: 3, type: "INCISOR" },
  { fdi: "32", universal: "23", name: "Lower Left Lateral Incisor", arch: "LOWER", quadrant: 3, type: "INCISOR" },
  { fdi: "33", universal: "22", name: "Lower Left Canine", arch: "LOWER", quadrant: 3, type: "CANINE" },
  { fdi: "34", universal: "21", name: "Lower Left First Premolar", arch: "LOWER", quadrant: 3, type: "PREMOLAR" },
  { fdi: "35", universal: "20", name: "Lower Left Second Premolar", arch: "LOWER", quadrant: 3, type: "PREMOLAR" },
  { fdi: "36", universal: "19", name: "Lower Left First Molar", arch: "LOWER", quadrant: 3, type: "MOLAR" },
  { fdi: "37", universal: "18", name: "Lower Left Second Molar", arch: "LOWER", quadrant: 3, type: "MOLAR" },
  { fdi: "38", universal: "17", name: "Lower Left Third Molar", arch: "LOWER", quadrant: 3, type: "MOLAR" },
];

export function formatToothCode(
  tooth: ToothDefinition,
  system: ToothNumberingSystem
): string {
  return system === "FDI" ? tooth.fdi : tooth.universal;
}
