import fs from 'fs/promises';
import path from 'path';
import type { ConversationEntry } from '../types/index.js';

export class ConversationDocument {
  private entries: ConversationEntry[] = [];
  private turnCounter: number = 0;

  addEntry(speaker: string, content: string): ConversationEntry {
    const entry: ConversationEntry = {
      speaker,
      content,
      timestamp: new Date(),
      turnNumber: this.turnCounter++,
    };
    this.entries.push(entry);
    return entry;
  }

  addSilence(): ConversationEntry {
    return this.addEntry('SILENCE', '');
  }

  addFacilitator(content: string): ConversationEntry {
    return this.addEntry('FACILITATOR', content);
  }

  getHistory(): ConversationEntry[] {
    return [...this.entries];
  }

  getLastEntry(): ConversationEntry | undefined {
    return this.entries[this.entries.length - 1];
  }

  getLastNonSilenceEntry(): ConversationEntry | undefined {
    for (let i = this.entries.length - 1; i >= 0; i--) {
      if (this.entries[i].speaker !== 'SILENCE') {
        return this.entries[i];
      }
    }
    return undefined;
  }

  getTurnCount(): number {
    return this.turnCounter;
  }

  // Format for display/output
  formatForDisplay(): string {
    const lines: string[] = [];

    for (const entry of this.entries) {
      if (entry.speaker === 'SILENCE') {
        lines.push('\n[A thoughtful pause as participants consider what has been said.]\n');
      } else {
        lines.push(`[${entry.speaker}]: ${entry.content}\n`);
      }
    }

    return lines.join('\n');
  }

  // Save to file
  async saveToFile(outputDir: string, filename?: string): Promise<string> {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fname = filename || `seminar-${timestamp}.txt`;
    const filepath = path.join(outputDir, fname);

    await fs.mkdir(outputDir, { recursive: true });

    const content = this.formatForDisplay();
    await fs.writeFile(filepath, content, 'utf-8');

    return filepath;
  }

  // Save as JSON for analysis
  async saveAsJSON(outputDir: string, filename?: string): Promise<string> {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fname = filename || `seminar-${timestamp}.json`;
    const filepath = path.join(outputDir, fname);

    await fs.mkdir(outputDir, { recursive: true });

    const data = {
      generatedAt: new Date().toISOString(),
      totalTurns: this.turnCounter,
      entries: this.entries,
    };

    await fs.writeFile(filepath, JSON.stringify(data, null, 2), 'utf-8');

    return filepath;
  }
}
