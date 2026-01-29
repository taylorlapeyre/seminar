import { Agent } from '../agents/Agent.js';
import { AgentFactory } from '../agents/AgentFactory.js';
import { TurnSelector } from './TurnSelector.js';
import { DirectedSpeechDetector } from '../conversation/DirectedSpeechDetector.js';
import { ConversationDocument } from '../conversation/ConversationDocument.js';
import { TextProcessor } from '../text/TextProcessor.js';
import type { Config } from '../types/index.js';
import fs from 'fs/promises';

export class Orchestrator {
  private config: Config;
  private agents: Map<string, Agent> = new Map();
  private turnSelector!: TurnSelector;
  private speechDetector!: DirectedSpeechDetector;
  private conversation: ConversationDocument;
  private textProcessor: TextProcessor;

  constructor(config: Config) {
    this.config = config;
    this.conversation = new ConversationDocument();
    this.textProcessor = new TextProcessor();
  }

  async initialize(): Promise<void> {
    console.log('Initializing Great Books Seminar Simulator...\n');

    // Load seminar rules
    console.log('Loading seminar rules...');
    const seminarRules = await fs.readFile(this.config.rulesPath, 'utf-8');

    // Load the work text (supports PDF or plain text)
    console.log(`Loading work text from ${this.config.textPath}...`);
    let workText: string;
    try {
      workText = await this.textProcessor.load(this.config.textPath);
      console.log(`Loaded text: ${workText.length} characters\n`);
    } catch (error) {
      console.log('Text file not found or could not be loaded. Using placeholder text.\n');
      workText = '[The text to be discussed would be loaded here]';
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
      workText,
      this.config,
      preamble
    );

    for (const agent of agentList) {
      this.agents.set(agent.name, agent);
    }

    // Initialize turn selector
    const profiles = agentList.map((a) => a.profile);
    this.turnSelector = new TurnSelector(profiles, this.config.silenceChance);

    // Initialize speech detector
    const names = agentList.map((a) => a.name);
    this.speechDetector = new DirectedSpeechDetector(names);

    console.log('Initialization complete.\n');
  }

  async runSeminar(): Promise<void> {
    console.log('=== Beginning Seminar Discussion ===\n');

    // Opening question from facilitator
    this.conversation.addFacilitator(this.config.openingQuestion);
    console.log(`[FACILITATOR]: ${this.config.openingQuestion}\n`);

    // Main discussion loop
    for (let turn = 0; turn < this.config.maxTurns; turn++) {
      await this.runTurn(turn);
    }

    console.log('\n=== Seminar Discussion Complete ===\n');

    // Print statistics
    this.printStats();

    // Save output
    await this.saveOutput();
  }

  private async runTurn(turnNumber: number): Promise<void> {
    // Get the last message to analyze for directed speech
    const lastEntry = this.conversation.getLastNonSilenceEntry();
    const lastMessage = lastEntry?.content || '';

    // Detect directed speech
    const directedSpeech = this.speechDetector.detect(lastMessage);

    // Select next speaker
    const selectedSpeaker = this.turnSelector.selectNextSpeaker(directedSpeech);

    if (!selectedSpeaker) {
      // Silence turn
      this.conversation.addSilence();
      this.turnSelector.recordTurn(null);
      console.log('[A thoughtful pause as participants consider what has been said.]\n');
      return;
    }

    // Get the selected agent
    const agent = this.agents.get(selectedSpeaker);
    if (!agent) {
      console.error(`Agent ${selectedSpeaker} not found!`);
      return;
    }

    // Generate response
    try {
      const response = await agent.generateResponse(this.conversation.getHistory());

      // Record the turn
      this.conversation.addEntry(selectedSpeaker, response);
      this.turnSelector.recordTurn(selectedSpeaker);

      console.log(`[${selectedSpeaker}]: ${response}\n`);
    } catch (error) {
      console.error(`Error generating response for ${selectedSpeaker}:`, error);
      // On error, record as a silence to keep the conversation going
      this.conversation.addSilence();
      this.turnSelector.recordTurn(null);
    }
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
