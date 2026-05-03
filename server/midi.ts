import { buildProgramChangeMessages } from "../shared/jx305.js";
import type { MidiStatus, Patch } from "../shared/types.js";

export interface MidiAdapter {
  status(): MidiStatus;
  connect(): MidiStatus;
  selectPatch(patch: Patch): Promise<{ messages: number[][]; status: MidiStatus }>;
  auditionPatch(patch: Patch): Promise<{ messages: number[][]; status: MidiStatus; phrase: string }>;
  panic(): Promise<MidiStatus>;
}

export class MockMidiAdapter implements MidiAdapter {
  private connected = false;
  private lastEvent: string | null = "Mock MIDI ready. No hardware writes will be performed.";

  status(): MidiStatus {
    return {
      mode: "mock",
      connected: this.connected,
      inputName: this.connected ? "JX-305 Wizard Mock In" : null,
      outputName: this.connected ? "JX-305 Wizard Mock Out" : null,
      lastEvent: this.lastEvent,
      destructiveWritesEnabled: false
    };
  }

  connect(): MidiStatus {
    this.connected = true;
    this.lastEvent = "Mock MIDI connected. Program changes are logged, not sent.";
    return this.status();
  }

  async selectPatch(patch: Patch): Promise<{ messages: number[][]; status: MidiStatus }> {
    const messages = buildProgramChangeMessages(
      1,
      patch.bankSelect.msb,
      patch.bankSelect.lsb,
      patch.bankSelect.program
    );
    this.lastEvent = `Select ${patch.bankLabel} ${patch.slot} ${patch.name}: MSB ${patch.bankSelect.msb}, LSB ${patch.bankSelect.lsb}, PC ${patch.bankSelect.program}`;
    return { messages, status: this.status() };
  }

  async auditionPatch(patch: Patch): Promise<{ messages: number[][]; status: MidiStatus; phrase: string }> {
    const select = await this.selectPatch(patch);
    const phraseMessages = [
      [0x90, 60, 96],
      [0x80, 60, 0],
      [0x90, 64, 92],
      [0x80, 64, 0],
      [0x90, 67, 92],
      [0x80, 67, 0],
      [0x90, 72, 100],
      [0x80, 72, 0]
    ];
    this.lastEvent = `Audition queued for ${patch.name} using a non-destructive note phrase.`;
    return { messages: [...select.messages, ...phraseMessages], status: this.status(), phrase: "C3 E3 G3 C4" };
  }

  async panic(): Promise<MidiStatus> {
    this.lastEvent = "All Notes Off / All Sound Off requested in mock mode.";
    return this.status();
  }
}

export function createMidiAdapter(): MidiAdapter {
  return new MockMidiAdapter();
}
