export type Machine = "3201SD" | "3701HD";
export interface Channel {
  channel: number;
  name: string;
  format: string;
  paper: string;
  fit: string;
  sizes: { widthMm: number; lengthMm: number; paperCode: number }[];
}
export function listChannels(machine: Machine): Channel[];
export function createAutprint(
  files: { name: string; qty: number }[],
  channel: number,
  options: { machine: Machine },
): string;
