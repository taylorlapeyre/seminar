import type { DirectedSpeechResult } from '../types/index.js';

export class DirectedSpeechDetector {
  private participantNames: string[];
  private namePatterns: Map<string, RegExp[]>;

  constructor(participantNames: string[]) {
    this.participantNames = participantNames;
    this.namePatterns = new Map();

    // Build regex patterns for each name
    for (const name of participantNames) {
      const patterns = [
        // Direct address at start: "Marcus, what do you think..."
        new RegExp(`^${name},?\\s`, 'i'),
        // Direct address with question: "What do you think, Marcus?"
        new RegExp(`,\\s*${name}\\??\\s*$`, 'i'),
        // Question ending with name: "...don't you think so, Marcus?"
        new RegExp(`${name}\\?`, 'i'),
        // Explicit address: "I'd like to hear from Marcus"
        new RegExp(`\\b(hear from|ask|to)\\s+${name}\\b`, 'i'),
        // "@" style mention (informal): "@Marcus"
        new RegExp(`@${name}\\b`, 'i'),
      ];
      this.namePatterns.set(name, patterns);
    }
  }

  detect(message: string): DirectedSpeechResult {
    let directlyAddressed: string | null = null;
    const mentioned: string[] = [];

    for (const name of this.participantNames) {
      const patterns = this.namePatterns.get(name)!;

      // Check for direct address (stronger signal)
      const isDirectlyAddressed = patterns.some((pattern) => pattern.test(message));

      // Check for any mention
      const isMentioned = new RegExp(`\\b${name}\\b`, 'i').test(message);

      if (isDirectlyAddressed) {
        // Only one person can be "directly addressed" - pick the first/strongest match
        if (!directlyAddressed) {
          directlyAddressed = name;
        }
      } else if (isMentioned) {
        mentioned.push(name);
      }
    }

    return { directlyAddressed, mentioned };
  }

  // Detect if the message ends with a question (indicates someone should respond)
  isQuestion(message: string): boolean {
    const trimmed = message.trim();
    return trimmed.endsWith('?');
  }

  // Get all names mentioned in any form
  getAllMentioned(message: string): string[] {
    const result: string[] = [];
    for (const name of this.participantNames) {
      if (new RegExp(`\\b${name}\\b`, 'i').test(message)) {
        result.push(name);
      }
    }
    return result;
  }
}
