export type PhilosophicalLeaning =
  | 'stoic'
  | 'existentialist'
  | 'pragmatist'
  | 'empiricist'
  | 'religious_traditional'
  | 'skeptic'
  | 'romantic'
  | 'rationalist'
  | 'naturalist'
  | 'idealist';

export type AcademicBackground =
  | 'philosophy'
  | 'literature'
  | 'sciences'
  | 'theology'
  | 'history'
  | 'classics'
  | 'psychology'
  | 'political_science'
  | 'arts';

export interface Personality {
  // Core traits (0.0 - 1.0)
  shyness: number;
  thoughtfulness: number;
  assertiveness: number;
  warmth: number;
  intellectualHumility: number;

  // Philosophical leanings (1-3 selected)
  philosophicalLeanings: PhilosophicalLeaning[];

  // Communication style
  verbosity: number;
  questionAsking: number;
  citationFrequency: number;

  // Background
  academicBackground: AcademicBackground;
}

export interface AgentProfile {
  name: string;
  personality: Personality;
}

export interface ConversationEntry {
  speaker: string; // Agent name or 'FACILITATOR' or 'SILENCE'
  content: string;
  timestamp: Date;
  turnNumber: number;
}

export interface SpeakingWeights {
  [agentName: string]: number;
}

export interface DirectedSpeechResult {
  directlyAddressed: string | null;
  mentioned: string[];
}

export interface Config {
  agentCount: number;
  maxTurns: number;
  textPath: string;
  rulesPath: string;
  preamblePath?: string;
  outputDir: string;
  openingQuestion: string;
  silenceChance: number;
  maxResponseTokens: number;
  model: string;
}

export interface AgentState {
  name: string;
  turnsSinceSpoke: number;
  totalTurns: number;
}

export interface OrchestratorState {
  currentTurn: number;
  conversationHistory: ConversationEntry[];
  agentStates: Map<string, AgentState>;
  lastSpeaker: string | null;
  secondToLastSpeaker: string | null;
}
