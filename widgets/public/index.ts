import type { Widget } from "../types";
import { Cpu, Disk, Memory, Network } from "./machine";

// Shared widgets, committed to git. List them here in display order; they show before your personal ones.
export const widgets: Widget[] = [Cpu, Memory, Disk, Network];
