import { Agent } from './Agent.js';
import { PersonalityGenerator, describePersonality } from './PersonalityGenerator.js';
import type { Config } from '../types/index.js';

export class AgentFactory {
  private personalityGenerator: PersonalityGenerator;

  constructor() {
    this.personalityGenerator = new PersonalityGenerator();
  }

  createAgents(
    count: number,
    seminarRules: string,
    workText: string,
    config: Config,
    preamble?: string
  ): Agent[] {
    // Generate all profiles first
    const profiles = this.personalityGenerator.generateAgents(count);

    // Log generated personalities
    console.log('\n=== Generated Seminar Participants ===\n');
    for (const profile of profiles) {
      console.log(`${profile.name}: ${describePersonality(profile.personality)}`);
    }
    console.log();

    // Create agents, passing other participants' names
    const agents: Agent[] = [];
    for (const profile of profiles) {
      const otherNames = profiles.filter((p) => p.name !== profile.name).map((p) => p.name);
      agents.push(new Agent(profile, seminarRules, workText, otherNames, config, preamble));
    }

    return agents;
  }

  reset(): void {
    this.personalityGenerator.reset();
  }
}
