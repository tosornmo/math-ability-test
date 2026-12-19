export const measurementUnits = {
  length: { mm: 1, cm: 10, dm: 100, m: 1000, km: 1000000 },
  weight: { mg: 1, g: 1000, kg: 1000000, t: 1000000000 },
  volume: { ml: 1, cl: 10, dl: 100, l: 1000 },
  time: { s: 1, min: 60, h: 3600 },
} as const;

export type MeasurementDimension = keyof typeof measurementUnits;

export function measurementValue(label: string, dimension: MeasurementDimension): bigint {
  const match = label.match(/^(\d+)(?:[.,](\d+))?\s*([a-z]+)$/u);
  if (!match) throw new Error(`Invalid measurement: ${label}`);
  const [, whole, fraction = "", unit] = match;
  const factor = Object.entries(measurementUnits[dimension]).find(([name]) => name === unit)?.[1];
  if (factor === undefined) throw new Error(`Unit ${unit} is not valid for ${dimension}.`);
  const numerator = BigInt(whole + fraction) * BigInt(factor);
  const denominator = BigInt(10) ** BigInt(fraction.length);
  if (numerator % denominator !== BigInt(0)) throw new Error(`Measurement is smaller than the supported base unit: ${label}`);
  return numerator / denominator;
}
