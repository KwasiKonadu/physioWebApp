// Chart palette + data shape, kept apart from the recharts components so pages can use them without
// pulling recharts into their initial bundle. Palette validated for colour-blind separation.
export const VIZ = { blue: "#a5dcd3", teal: "#5bb8a8", amber: "#e08a1e", grid: "#e8ecf1", axis: "#64748b" };

export interface TrendPoint {
  day: string; date: string; appointments: number; sessions: number; revenue: number; newPatients: number;
}
