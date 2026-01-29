import { Orchestrator } from './orchestrator/Orchestrator.js';
import type { Config } from './types/index.js';
import fs from 'fs/promises';
import path from 'path';

async function loadConfig(): Promise<Config> {
  const configPath = path.join(process.cwd(), 'config.json');

  try {
    const configData = await fs.readFile(configPath, 'utf-8');
    return JSON.parse(configData) as Config;
  } catch (error) {
    console.log('No config.json found, using defaults...');
    return {
      agentCount: 4,
      maxTurns: 30,
      textPath: './WORK.pdf',
      rulesPath: './RULES.txt',
      outputDir: './output',
      openingQuestion:
        "What does the author mean by 'the good life', and how does this conception compare to our modern understanding?",
      silenceChance: 0.15,
      maxResponseTokens: 500,
      model: 'claude-sonnet-4-20250514',
    };
  }
}

function parseArgs(): Partial<Config> {
  const args = process.argv.slice(2);
  const overrides: Partial<Config> = {};

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    if (arg === '--agents' && args[i + 1]) {
      overrides.agentCount = parseInt(args[++i], 10);
    } else if (arg === '--turns' && args[i + 1]) {
      overrides.maxTurns = parseInt(args[++i], 10);
    } else if (arg === '--text' && args[i + 1]) {
      overrides.textPath = args[++i];
    } else if (arg === '--question' && args[i + 1]) {
      overrides.openingQuestion = args[++i];
    } else if (arg === '--model' && args[i + 1]) {
      overrides.model = args[++i];
    } else if (arg === '--preamble' && args[i + 1]) {
      overrides.preamblePath = args[++i];
    } else if (arg === '--help' || arg === '-h') {
      printHelp();
      process.exit(0);
    }
  }

  return overrides;
}

function printHelp(): void {
  console.log(`
Great Books Seminar Simulator

Usage: npm run dev [options]

Options:
  --agents <n>       Number of seminar participants (default: 4)
  --turns <n>        Maximum number of discussion turns (default: 30)
  --text <path>      Path to the text to discuss (.pdf or .txt) (default: ./WORK.pdf)
  --preamble <path>  Path to context file (optional, default: ./PREAMBLE.txt)
  --question <str>   Opening question for the discussion
  --model <model>    Claude model to use (default: claude-sonnet-4-20250514)
  --help, -h         Show this help message

Configuration:
  You can also configure the seminar via config.json in the project root.

Environment:
  ANTHROPIC_API_KEY must be set in your environment.

Examples:
  npm run dev
  npm run dev -- --agents 6 --turns 50
  npm run dev -- --question "What is justice?"
`);
}

async function main(): Promise<void> {
  // Check for API key
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error('Error: ANTHROPIC_API_KEY environment variable is not set.');
    console.error('Please set it before running the seminar simulator.');
    process.exit(1);
  }

  // Load config and apply CLI overrides
  const config = await loadConfig();
  const overrides = parseArgs();
  const finalConfig: Config = { ...config, ...overrides };

  console.log('Great Books Seminar Simulator');
  console.log('=============================\n');
  console.log(`Configuration:`);
  console.log(`  Participants: ${finalConfig.agentCount}`);
  console.log(`  Max Turns: ${finalConfig.maxTurns}`);
  console.log(`  Text: ${finalConfig.textPath}`);
  console.log(`  Model: ${finalConfig.model}`);
  console.log();

  // Create and run orchestrator
  const orchestrator = new Orchestrator(finalConfig);

  try {
    await orchestrator.initialize();
    await orchestrator.runSeminar();
  } catch (error) {
    console.error('Fatal error:', error);
    process.exit(1);
  }
}

main();
