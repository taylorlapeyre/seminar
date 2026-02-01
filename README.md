# Great Books Seminar Simulator

A multi-agent AI system that simulates a Great Books seminar discussion. Multiple Claude instances with distinct personalities engage in thoughtful dialogue around a shared text, following seminar etiquette.

## How It Works

```
                    +-------------------+
                    |   Orchestrator    |
                    | - Turn Selection  |
                    | - Process Manager |
                    +--------+----------+
                             |
        +--------------------+--------------------+
        |                    |                    |
   +----v----+          +----v----+          +----v----+
   |  Claude |          |  Claude |          |  Claude |
   | Session |          | Session |          | Session |
   |"Eleanor"|          |"Marcus" |          | "Sofia" |
   +---------+          +---------+          +---------+
   (persistent)         (persistent)         (persistent)
```

Each participant is a persistent Claude Code session with:
- A unique personality (shyness, agreeableness, formality, etc.)
- A pre-formed stance on the text (thesis, burning points, skepticism)
- Memory of everything they've said in the discussion

The orchestrator manages turn-taking, ensuring natural conversation flow with directed speech detection, cooldown periods, and occasional thoughtful silences.

## Prerequisites

- [Claude Code CLI](https://claude.ai/code) installed and authenticated
- Node.js 18+

## Quick Start

```bash
# Install dependencies
npm install

# Run with defaults (uses WORK.pdf and RULES.txt in project root)
npm run dev

# Or customize
npm run dev -- --agents 4 --turns 20 --question "What is the nature of justice?"
```

## Configuration

### Command Line Options

```
--agents <n>       Number of seminar participants (default: 4)
--turns <n>        Maximum discussion turns (default: 30)
--text <path>      Path to text file (.pdf or .txt)
--preamble <path>  Optional context file
--question <str>   Opening question for discussion
--model <model>    Claude model to use
--help, -h         Show help
```

### config.json

```json
{
  "agentCount": 4,
  "maxTurns": 30,
  "textPath": "./WORK.pdf",
  "rulesPath": "./RULES.txt",
  "preamblePath": "./PREAMBLE.txt",
  "outputDir": "./output",
  "openingQuestion": "What does the author mean by 'the good life'?",
  "silenceChance": 0.15,
  "maxResponseTokens": 500,
  "model": "claude-sonnet-4-20250514"
}
```

## Project Structure

```
reading-group/
├── src/
│   ├── index.ts                      # CLI entry point
│   ├── orchestrator/
│   │   ├── Orchestrator.ts           # Main seminar loop
│   │   ├── TurnSelector.ts           # Speaker selection algorithm
│   │   ├── ProcessManager.ts         # Manages Claude sessions
│   │   ├── Facilitator.ts            # AI facilitator for guiding discussion
│   │   └── UrgencyEvaluator.ts       # Parallel urgency evaluation
│   ├── agents/
│   │   ├── Agent.ts                  # Agent class (session wrapper)
│   │   ├── AgentFactory.ts           # Creates agents
│   │   └── PersonalityGenerator.ts   # Random trait generation
│   ├── conversation/
│   │   ├── ConversationDocument.ts   # Conversation state
│   │   └── DirectedSpeechDetector.ts # Detects "@mentions"
│   ├── text/
│   │   └── TextProcessor.ts          # PDF/text extraction
│   ├── prompts/
│   │   ├── systemPrompt.ts           # Prompt construction
│   │   └── urgencyPrompt.ts          # Urgency evaluation prompts
│   └── types/
│       └── index.ts                  # TypeScript types
├── output/                           # Generated conversations
├── RULES.txt                         # Seminar guidelines
├── WORK.pdf                          # Text to discuss
└── PREAMBLE.txt                      # Optional context
```

## Personality System

Each agent has randomly generated traits using beta distributions for natural clustering:

### Core Traits (0.0 - 1.0)
- **Shyness** - How often they speak up
- **Assertiveness** - Confidence in expressing views
- **Warmth** - Supportiveness toward others
- **Intellectual Humility** - Openness to changing mind

### Conversational Dynamics
- **Agreeableness** - Tendency to agree vs. push back
- **Formality** - Casual and conversational to academic
- **Focusedness** - Stays on topic vs. goes on tangents
- **Interruptingness** - How eager to jump in

### Communication Style
- **Verbosity** - Response length
- **Question Asking** - Socratic tendency
- **Citation Frequency** - How often they quote the text
- **Conversational Style** - casual, thoughtful, direct, meandering, or provocative

### Pre-Discussion Stance

Before the seminar begins, each agent "reads" the text and forms:
- **Type**: strong_thesis, skeptical, exploratory, contrarian, connecting, or close_reader
- **Thesis**: Their main take in one sentence
- **Burning Point**: Something they really want to say
- **Text Focus**: A passage or idea they keep returning to
- **Stuck Point**: Something they keep coming back to even when others move on
- **Emotional Trigger**: A topic that makes them defensive if challenged

## Facilitator

The seminar has an AI facilitator that keeps the text alive in the conversation. Rather than policing citations, the facilitator poses substantive questions that make participants return to the text.

### Philosophy

Good facilitation sounds like:
- "What does the author actually say about [topic they're discussing]?"
- "There's a moment in the text where [specific thing happens] - how does that fit?"
- "The author uses the word [X] there - why that word?"

The facilitator has read the text and can bring up specific passages, images, or phrases relevant to the current discussion.

### When the Facilitator Intervenes

- **Discussion has become abstract** - A specific textual moment would ground it
- **Debating interpretations without the words** - Time to look at what's actually written
- **Topic exhausted** - A new angle into the text could open things up

### When the Facilitator Stays Silent

- Productive exchange happening (even if heated)
- Someone just cited text - let the group respond
- Disagreements or friction - that's fine, don't smooth it over
- Natural pauses - silence is fine

### Types of Intervention

- **Redirect to text** - Pose a substantive question about a specific passage
- **New question** - Open a new angle on the text
- **Cite text** - Ask someone to ground their point (used sparingly)
- **Call on quiet** - Occasionally invite someone in (rare)

The facilitator checks every 3-4 turns but won't intervene more than once every 5-6 turns minimum.

## Turn Selection: Urgency Bidding

Instead of weighted random selection, each agent evaluates their *urgency* to respond after every turn. This creates more natural turn-taking where people speak when they have something to say.

### How It Works

After each turn, all agents are asked (in parallel, using a fast model):
- Does this relate to my thesis or burning point?
- Did someone challenge something I care about?
- Does this touch my emotional trigger?
- Was I addressed or mentioned?

Each agent returns a score 0-10. The highest adjusted score speaks next.

### Personality Modifiers

```
final_score = urgency_score
            - 2 (if shyness > 0.6)        # Shy people need higher urgency to speak
            + 1 (if assertiveness > 0.6)  # Assertive people jump in more readily
            + noise (based on assertiveness) # Less assertive = more variance
            - 3 (if second-to-last speaker)
            + 2 (if directly addressed)
```

**Key rules:**
- Cannot speak twice in a row
- If all scores are below 2, silence occurs
- Directed speech gets a significant boost

## Sample Output

```
[FACILITATOR]: What does the author mean by 'the good life'?

[Eleanor]: I keep coming back to that garden at the end. After
everything - the earthquakes, the wars, the Inquisition - they all
just settle down and grow vegetables? It feels almost anticlimactic,
but maybe that's the point.

[Marcus]: Isn't that a cop-out though? Voltaire shows us all this
systemic injustice and then his answer is "tend your own garden"?
What about everyone still suffering?

[Helena]: I don't think he's saying ignore the world's problems. The
garden isn't withdrawal - it's about what you can actually do. The
dervish tells them philosophical speculation is useless.

[A thoughtful pause as participants consider what has been said.]

[Marcus]: But the dervish also literally slams the door in their
faces. I'm not sure we're supposed to take him as the voice of wisdom.
```

## Seminar Rules

The default `RULES.txt` includes guidelines like:
- Respect one another; challenge ideas, not people
- Avoid monologues; attend to those who want to speak
- Cite the text - it's what everyone has in common
- Silence isn't a problem; it's a sign everyone is thinking
- Be willing to change your mind

## Output

Conversations are saved to the `output/` directory in two formats:
- **Text file**: Human-readable transcript
- **JSON file**: Structured data with timestamps, turn numbers, and metadata

## Development

```bash
# Build TypeScript
npm run build

# Run from compiled JS
npm start

# Run directly with tsx (development)
npm run dev
```

## Architecture Notes

### Why Claude Code Sessions?

Instead of using the Anthropic API directly, this project spawns Claude Code CLI processes because:

1. **Persistent context** - Each agent's session maintains full conversation history
2. **Natural continuity** - Agents genuinely remember what they said
3. **Built-in retry logic** - Claude Code handles rate limits and errors
4. **No API key management** - Uses your existing Claude Code authentication

### Session Management

- Each agent gets a unique session ID (UUID)
- First message uses `--session-id` to create the session
- Subsequent messages use `--resume` to continue the conversation
- Sessions are isolated - each agent only sees their own history plus updates about what others said

### Model Usage

- **Conversation**: Claude Sonnet for agent responses and facilitator decisions
- **Urgency evaluation**: Claude Haiku for fast, parallel urgency scoring (all agents evaluated simultaneously)

## Limitations

- Requires Claude Code CLI to be installed and authenticated
- Each agent spawns a separate process (resource intensive for many agents)
- Long texts may hit context limits
- Session IDs must not conflict (uses UUIDs)

## License

MIT
