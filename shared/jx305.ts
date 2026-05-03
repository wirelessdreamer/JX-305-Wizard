export const JX305_DEVICE_ID_DEFAULT = 17;
export const JX305_MODEL_ID = [0x00, 0x0b] as const;
export const JX305_QUICK_MODEL_ID = 0x3a;
export const ROLAND_MANUFACTURER_ID = 0x41;

export function rolandChecksum(bytes: number[]): number {
  const total = bytes.reduce((sum, byte) => sum + byte, 0);
  const remainder = total % 128;
  return remainder === 0 ? 0 : 128 - remainder;
}

export function buildProgramChangeMessages(channel: number, msb: number, lsb: number, program: number): number[][] {
  if (channel < 1 || channel > 16) {
    throw new RangeError("MIDI channel must be 1-16.");
  }
  if ([msb, lsb, program].some((value) => value < 0 || value > 127)) {
    throw new RangeError("Bank and program values must be 0-127 MIDI bytes.");
  }

  const status = 0xb0 + (channel - 1);
  const programStatus = 0xc0 + (channel - 1);
  return [
    [status, 0x00, msb],
    [status, 0x20, lsb],
    [programStatus, program - 1]
  ];
}

export function buildDataSet1(deviceId: number, address: number[], data: number[], quick = false): number[] {
  if (address.length !== 4) {
    throw new RangeError("Roland DT1 address must contain four bytes.");
  }
  const model = quick ? [JX305_QUICK_MODEL_ID] : [...JX305_MODEL_ID];
  const command = 0x12;
  const checksum = rolandChecksum([...address, ...data]);
  return [0xf0, ROLAND_MANUFACTURER_ID, deviceId - 1, ...model, command, ...address, ...data, checksum, 0xf7];
}

export function buildRequestData1(deviceId: number, address: number[], size: number[], quick = false): number[] {
  if (address.length !== 4 || size.length !== 4) {
    throw new RangeError("Roland RQ1 address and size must contain four bytes each.");
  }
  const model = quick ? [JX305_QUICK_MODEL_ID] : [...JX305_MODEL_ID];
  const command = 0x11;
  const checksum = rolandChecksum([...address, ...size]);
  return [0xf0, ROLAND_MANUFACTURER_ID, deviceId - 1, ...model, command, ...address, ...size, checksum, 0xf7];
}
