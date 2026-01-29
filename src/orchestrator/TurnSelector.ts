import type { AgentProfile, AgentState, SpeakingWeights, DirectedSpeechResult } from '../types/index.js';

export class TurnSelector {
  private agentProfiles: Map<string, AgentProfile>;
  private agentStates: Map<string, AgentState>;
  private lastSpeaker: string | null = null;
  private secondToLastSpeaker: string | null = null;
  private silenceChance: number;

  constructor(profiles: AgentProfile[], silenceChance: number = 0.15) {
    this.agentProfiles = new Map();
    this.agentStates = new Map();
    this.silenceChance = silenceChance;

    for (const profile of profiles) {
      this.agentProfiles.set(profile.name, profile);
      this.agentStates.set(profile.name, {
        name: profile.name,
        turnsSinceSpoke: 999, // Large number so everyone starts "cold"
        totalTurns: 0,
      });
    }
  }

  selectNextSpeaker(directedSpeech: DirectedSpeechResult): string | null {
    const weights = this.calculateWeights(directedSpeech);

    // Check for silence (but not if someone is directly addressed)
    if (!directedSpeech.directlyAddressed && this.shouldBeSilent(weights)) {
      return null;
    }

    // Weighted random selection
    const totalWeight = Object.values(weights).reduce((sum, w) => sum + w, 0);

    if (totalWeight === 0) {
      const eligible = Array.from(this.agentProfiles.keys()).filter(
        (name) => name !== this.lastSpeaker
      );
      return eligible[Math.floor(Math.random() * eligible.length)] || null;
    }

    let random = Math.random() * totalWeight;

    for (const [name, weight] of Object.entries(weights)) {
      random -= weight;
      if (random <= 0) {
        return name;
      }
    }

    return Object.keys(weights)[0];
  }

  private calculateWeights(directedSpeech: DirectedSpeechResult): SpeakingWeights {
    const weights: SpeakingWeights = {};

    for (const [name, profile] of this.agentProfiles) {
      const state = this.agentStates.get(name)!;
      const p = profile.personality;

      // Base weight
      let weight = 1.0;

      // Shyness factor
      weight *= 1 - p.shyness * 0.8;

      // Interruptingness - people who interrupt more are more likely to jump in
      weight *= 0.7 + p.interruptingness * 0.6;

      // Low agreeableness = more likely to want to respond (to disagree)
      // This makes contrarian types more eager to speak after someone else
      if (this.lastSpeaker && p.agreeableness < 0.4) {
        weight *= 1.3;
      }

      // Directed speech factors
      if (directedSpeech.directlyAddressed === name) {
        weight *= 5.0;
      } else if (directedSpeech.mentioned.includes(name)) {
        weight *= 1.5;
      }

      // Cooldown factor
      if (name === this.lastSpeaker) {
        weight = 0; // Cannot speak twice in a row
      } else if (name === this.secondToLastSpeaker) {
        weight *= 0.3;
      }

      // Participation balancing
      if (state.turnsSinceSpoke > 5) {
        weight *= 1.2;
      }

      // Random noise (±30% for more variety)
      weight *= 0.7 + Math.random() * 0.6;

      weights[name] = Math.max(0, weight);
    }

    return weights;
  }

  private shouldBeSilent(weights: SpeakingWeights): boolean {
    let silenceProb = this.silenceChance;

    const avgTurnsSinceSpoke =
      Array.from(this.agentStates.values()).reduce((sum, s) => sum + s.turnsSinceSpoke, 0) /
      this.agentStates.size;

    if (avgTurnsSinceSpoke < 2) {
      silenceProb *= 1.5;
    }

    return Math.random() < silenceProb;
  }

  recordTurn(speaker: string | null): void {
    this.secondToLastSpeaker = this.lastSpeaker;
    this.lastSpeaker = speaker;

    for (const state of this.agentStates.values()) {
      if (speaker && state.name === speaker) {
        state.turnsSinceSpoke = 0;
        state.totalTurns++;
      } else if (speaker) {
        state.turnsSinceSpoke++;
      }
    }
  }

  getStats(): { name: string; totalTurns: number }[] {
    return Array.from(this.agentStates.values())
      .map((s) => ({ name: s.name, totalTurns: s.totalTurns }))
      .sort((a, b) => b.totalTurns - a.totalTurns);
  }
}
