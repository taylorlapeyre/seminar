import { Agent } from '../agents/Agent.js';
import { AgentFactory } from '../agents/AgentFactory.js';
import { TurnSelector } from './TurnSelector.js';
import { ProcessManager } from './ProcessManager.js';
import { Facilitator } from './Facilitator.js';
import { DirectedSpeechDetector } from '../conversation/DirectedSpeechDetector.js';
import { ConversationDocument } from '../conversation/ConversationDocument.js';
import { TextProcessor } from '../text/TextProcessor.js';
import { UrgencyEvaluator } from './UrgencyEvaluator.js';
import type { Config } from '../types/index.js';
import fs from 'fs/promises';

export class Orchestrator {
  private config: Config;
  private agents: Map<string, Agent> = new Map();
  private processManager: ProcessManager;
  private facilitator!: Facilitator;
  private turnSelector!: TurnSelector;
  private speechDetector!: DirectedSpeechDetector;
  private urgencyEvaluator!: UrgencyEvaluator;
  private conversation: ConversationDocument;
  private textProcessor: TextProcessor;
  private workText: string = '';

  constructor(config: Config) {
    this.config = config;
    this.conversation = new ConversationDocument();
    this.textProcessor = new TextProcessor();
    this.processManager = new ProcessManager();
  }

  async initialize(): Promise<void> {
    console.log('Initializing Great Books Seminar Simulator...\n');

    // Load seminar rules
    console.log('Loading seminar rules...');
    const seminarRules = await fs.readFile(this.config.rulesPath, 'utf-8');

    // Load the work text
    console.log(`Loading work text from ${this.config.textPath}...`);
    try {
      this.workText = await this.textProcessor.load(this.config.textPath);
      console.log(`Loaded text: ${this.workText.length} characters\n`);
    } catch (error) {
      console.log('Text file not found or could not be loaded. Using placeholder text.\n');
      this.workText = '[The text to be discussed would be loaded here]';
    }

    // Load optional preamble
    let preamble: string | undefined;
    if (this.config.preamblePath) {
      try {
        preamble = await fs.readFile(this.config.preamblePath, 'utf-8');
        console.log(`Loaded preamble: ${preamble.length} characters\n`);
      } catch (error) {
        console.log('Preamble file not found, continuing without it.\n');
      }
    }

    // Create agents
    console.log(`Creating ${this.config.agentCount} seminar participants...`);
    const factory = new AgentFactory();
    const agentList = factory.createAgents(
      this.config.agentCount,
      seminarRules,
      this.workText,
      this.config,
      preamble
    );

    // Attach each agent to the process manager
    for (const agent of agentList) {
      agent.attachToProcessManager(this.processManager);
      this.agents.set(agent.name, agent);
    }

    // Generate stances for each agent
    console.log('\nParticipants are reading the text and forming their initial takes...\n');
    for (const agent of agentList) {
      const stance = await agent.generateStance(this.config.openingQuestion);
      console.log(`${agent.name}:`);
      console.log(`  Type: ${stance.type}`);
      console.log(`  Take: "${stance.thesis}"`);
      console.log(`  Burning point: "${stance.burningPoint}"`);
      console.log();
    }

    // Initialize facilitator
    const participantNames = agentList.map((a) => a.name);
    this.facilitator = new Facilitator(
      this.processManager,
      participantNames,
      this.config.openingQuestion,
      this.workText.substring(0, 8000), // More text for facilitator to check citations
      {
        minTurnsBetweenInterventions: 5,
        checkInterval: 3,
      }
    );
    await this.facilitator.initialize();

    // Initialize turn selector
    const profiles = agentList.map((a) => a.profile);
    this.turnSelector = new TurnSelector(profiles, this.config.silenceChance);

    // Initialize speech detector
    this.speechDetector = new DirectedSpeechDetector(participantNames);

    // Initialize urgency evaluator
    this.urgencyEvaluator = new UrgencyEvaluator(this.processManager);

    console.log('Initialization complete.\n');
  }

  async runSeminar(): Promise<void> {
    console.log('=== Beginning Seminar Discussion ===\n');

    // Opening question from facilitator
    this.conversation.addFacilitator(this.config.openingQuestion);
    console.log(`[FACILITATOR]: ${this.config.openingQuestion}\n`);

    // Main discussion loop
    for (let turn = 0; turn < this.config.maxTurns; turn++) {
      // Check if facilitator should consider intervening
      if (this.facilitator.shouldConsiderIntervention()) {
        const action = await this.facilitator.decideIntervention(
          this.conversation.getHistory()
        );

        const intervention = this.facilitator.formatIntervention(action);
        if (intervention) {
          this.conversation.addFacilitator(intervention);
          console.log(`[FACILITATOR]: ${intervention}\n`);
          continue;
        }
      }

      const hadCitation = await this.runTurn(turn);
      this.facilitator.recordTurn(hadCitation);
    }

    console.log('\n=== Seminar Discussion Complete ===\n');

    this.printStats();
    await this.saveOutput();
    await this.processManager.shutdown();
  }

  private async runTurn(turnNumber: number): Promise<boolean> {
    const lastEntry = this.conversation.getLastNonSilenceEntry();
    const lastMessage = lastEntry?.content || '';

    const directedSpeech = this.speechDetector.detect(lastMessage);

    // Evaluate urgency for all agents in parallel
    const urgencyScores = await this.urgencyEvaluator.evaluateAll(
      Array.from(this.agents.values()),
      lastMessage,
      directedSpeech
    );

    // Select speaker based on urgency
    const selectedSpeaker = this.turnSelector.selectByUrgency(urgencyScores);

    if (!selectedSpeaker) {
      this.conversation.addSilence();
      this.turnSelector.recordTurn(null);
      console.log('[A thoughtful pause as participants consider what has been said.]\n');
      return false;
    }

    const agent = this.agents.get(selectedSpeaker);
    if (!agent) {
      console.error(`Agent ${selectedSpeaker} not found!`);
      return false;
    }

    try {
      const response = await agent.generateResponse(this.conversation.getHistory());

      this.conversation.addEntry(selectedSpeaker, response);
      this.turnSelector.recordTurn(selectedSpeaker);
      console.log(`[${selectedSpeaker}]: ${response}\n`);

      // Check if response contained a citation
      return this.hasCitation(response);
    } catch (error) {
      const errMsg = (error as Error).message;
      console.error(`Error from ${selectedSpeaker}: ${errMsg.substring(0, 100)}`);
      this.conversation.addSilence();
      this.turnSelector.recordTurn(null);
      return false;
    }
  }

  private hasCitation(text: string): boolean {
    const citationPatterns = [
      /the (text|author|passage) (says|states|argues|claims|writes)/i,
      /in the text/i,
      /quote[sd]?/i,
      /"[^"]{20,}"/,
      /passage (about|where|that)/i,
      /when (he|she|they|the author) (says|writes|argues)/i,
      /this (line|sentence|paragraph|section|part)/i,
      /the (line|part|bit) (about|where)/i,
      /according to/i,
      /the author('s)?/i,
    ];

    for (const pattern of citationPatterns) {
      if (pattern.test(text)) {
        return true;
      }
    }
    return false;
  }

  private printStats(): void {
    console.log('Participation Statistics:');
    const stats = this.turnSelector.getStats();
    for (const { name, totalTurns } of stats) {
      const percentage = ((totalTurns / this.config.maxTurns) * 100).toFixed(1);
      console.log(`  ${name}: ${totalTurns} turns (${percentage}%)`);
    }
    console.log();
  }

  private async saveOutput(): Promise<void> {
    try {
      const txtPath = await this.conversation.saveToFile(this.config.outputDir);
      console.log(`Conversation saved to: ${txtPath}`);

      const jsonPath = await this.conversation.saveAsJSON(this.config.outputDir);
      console.log(`JSON data saved to: ${jsonPath}`);
    } catch (error) {
      console.error('Error saving output:', error);
    }
  }
}
