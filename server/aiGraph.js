import { tool } from '@langchain/core/tools'
import { Annotation, END, START, StateGraph } from '@langchain/langgraph'
import { z } from 'zod'

const GenerationState = Annotation.Root({
  projectId: Annotation(),
  apiKey: Annotation(),
  model: Annotation(),
  prompt: Annotation(),
  assetType: Annotation(),
  mode: Annotation(),
  projectContext: Annotation(),
  targetScript: Annotation(),
  contextScripts: Annotation(),
  intent: Annotation(),
  assetRoute: Annotation(),
  taskPlan: Annotation(),
  selectedTool: Annotation(),
  toolInput: Annotation(),
  generatedCode: Annotation(),
  suggestedName: Annotation(),
  resultSummary: Annotation(),
  validation: Annotation(),
  finalAsset: Annotation(),
  savedAsset: Annotation(),
  finalError: Annotation(),
  retryCount: Annotation({
    reducer: (_current, update) => update,
    default: () => 0,
  }),
  steps: Annotation({
    reducer: (current, update) => current.concat(update || []),
    default: () => [],
  }),
})

export function createAssetGenerationRunner({
  Asset,
  serializeAsset,
  buildTransientScriptAsset,
  buildNameFromPrompt,
  defaultOpenAiModel,
}) {
  const scriptGeneratorTool = tool(
    async ({ description }, config) => {
      const state = config?.metadata?.state

      if (!state?.apiKey) {
        throw new Error('OpenAI API key is not configured')
      }

      const response = await requestStructuredJson({
        apiKey: state.apiKey,
        model: state.model || defaultOpenAiModel,
        temperature: 0.35,
        systemInstructions: [
          'You generate Roblox Lua scripts for a tool called DevForge.',
          'Return a single JSON object with exactly two keys: name and code.',
          'name must be a concise PascalCase script name with no file extension.',
          'The code value must be a complete Lua script with no markdown fences.',
          'Prefer practical, directly usable Roblox Lua.',
        ],
        userPayload: {
          description,
        },
      })

      return {
        name: normalizeScriptName(response?.name),
        code: normalizeLuaCode(response?.code),
      }
    },
    {
      name: 'script_generator',
      description: 'Generate or revise a Roblox Lua script from a natural-language description.',
      schema: z.object({
        description: z.string().min(1),
      }),
    }
  )

  const debugTool = tool(
    async ({ code, error }, config) => {
      const state = config?.metadata?.state

      if (!state?.apiKey) {
        throw new Error('OpenAI API key is not configured')
      }

      const response = await requestStructuredJson({
        apiKey: state.apiKey,
        model: state.model || defaultOpenAiModel,
        temperature: 0.2,
        systemInstructions: [
          'You fix Roblox Lua scripts for a tool called DevForge.',
          'Return a single JSON object with exactly two keys: fixedCode and explanation.',
          'fixedCode must contain the full corrected Lua script with no markdown fences.',
          'explanation must briefly explain what was fixed.',
          'Preserve the original script intent unless the error requires a structural correction.',
        ],
        userPayload: {
          code,
          error,
        },
      })

      return {
        fixedCode: normalizeLuaCode(response?.fixedCode),
        explanation: typeof response?.explanation === 'string'
          ? response.explanation.trim()
          : 'Adjusted the Lua script to resolve validation issues.',
      }
    },
    {
      name: 'debug_tool',
      description: 'Fix a Roblox Lua script when validation or runtime-style errors are detected.',
      schema: z.object({
        code: z.string().min(1),
        error: z.string().min(1),
      }),
    }
  )

  const intentClassifierNode = async (state) => {
    const normalizedPrompt = String(state.prompt || '').toLowerCase()
    let intent = state.mode === 'edit-script' ? 'edit_script' : 'generate_script'

    if (state.mode === 'edit-script' && /debug|fix|error|bug|repair/.test(normalizedPrompt)) {
      intent = 'debug_script'
    }

    return {
      intent,
      steps: [`Intent Classifier: ${intent}`],
    }
  }

  const assetTypeRouterNode = async (state) => ({
    assetRoute: state.assetType === 'script' ? 'script' : 'unsupported',
    steps: [
      state.assetType === 'script'
        ? 'Asset Type Router: script workflow selected'
        : `Asset Type Router: ${state.assetType} is not supported by the LangGraph workflow`,
    ],
  })

  const taskPlannerNode = async (state) => {
    const taskPlan = {
      objective: state.mode === 'edit-script'
        ? 'Revise the selected Roblox Lua script while preserving its purpose.'
        : 'Generate a new Roblox Lua script from the user prompt.',
      inputs: {
        prompt: state.prompt,
        projectName: state.projectContext?.name || 'Untitled Project',
        hasTargetScript: Boolean(state.targetScript?.content),
        contextScriptCount: Array.isArray(state.contextScripts) ? state.contextScripts.length : 0,
      },
      validationFocus: [
        'Return runnable Lua without markdown fences.',
        'Keep the output aligned with the prompt and Roblox use case.',
        state.mode === 'edit-script'
          ? 'Ensure the revised script is materially different from the original when changes are requested.'
          : 'Ensure the generated script has a clear entry point or callable behavior.',
      ],
    }

    return {
      taskPlan,
      steps: ['Task Planner: assembled generation plan and validation criteria'],
    }
  }

  const toolSelectorNode = async (state) => {
    const selectedTool = state.validation?.status === 'retry' || state.intent === 'debug_script'
      ? 'debug_tool'
      : 'script_generator'

    const toolInput = selectedTool === 'debug_tool'
      ? {
          code: state.generatedCode || state.targetScript?.content || '',
          error: state.validation?.error || 'The generated script did not pass validation.',
        }
      : {
          description: buildScriptGeneratorDescription(state),
        }

    return {
      selectedTool,
      toolInput,
      steps: [`Tool Selector: ${selectedTool}`],
    }
  }

  const toolExecutionNode = async (state) => {
    if (state.selectedTool === 'debug_tool') {
      const debugResult = await debugTool.invoke(state.toolInput, {
        metadata: { state },
      })

      return {
        generatedCode: debugResult.fixedCode,
        resultSummary: debugResult.explanation,
        steps: ['Tool Execution: debug_tool fixed the generated script'],
      }
    }

    const generationResult = await scriptGeneratorTool.invoke(state.toolInput, {
      metadata: { state },
    })

    return {
      generatedCode: generationResult.code,
      suggestedName: generationResult.name,
      resultSummary: state.mode === 'edit-script'
        ? 'Prepared an updated version of the selected script.'
        : 'Generated a new script from the prompt.',
      steps: ['Tool Execution: script_generator produced Lua code'],
    }
  }

  const validatorNode = async (state) => {
    const validation = validateGeneratedScript(state)
    const steps = [`Validator: ${validation.status}`]

    if (validation.status === 'retry') {
      return {
        validation,
        retryCount: (state.retryCount || 0) + 1,
        steps,
      }
    }

    return {
      validation,
      steps,
    }
  }

  const formatterNode = async (state) => {
    if (state.assetRoute !== 'script') {
      return {
        finalError: `${state.assetType} generation is not implemented in the LangGraph workflow yet.`,
        steps: ['Formatter: exited with unsupported asset type'],
      }
    }

    if (state.validation?.status === 'failed') {
      return {
        finalError: state.validation.error || 'The generated script could not be validated.',
        steps: ['Formatter: exited with validation failure'],
      }
    }

    const name = state.mode === 'edit-script' && state.targetScript?.name
      ? state.targetScript.name
      : normalizeScriptName(state.suggestedName, buildNameFromPrompt(state.prompt, 'script'))

    return {
      finalAsset: {
        name,
        resultSummary: state.resultSummary || (state.mode === 'edit-script'
          ? 'Updated the selected script.'
          : 'Generated a new script.'),
        steps: state.steps,
        data: {
          code: state.generatedCode,
          scriptType: state.targetScript?.scriptType || 'server',
          language: 'lua',
        },
      },
      steps: ['Formatter: normalized graph output into an asset payload'],
    }
  }

  const saveAssetNode = async (state) => {
    if (state.finalError || !state.finalAsset) {
      return {
        steps: ['Save Asset Node: skipped persistence because the run did not produce a saveable asset'],
      }
    }

    if (state.mode === 'edit-script') {
      const transientAsset = buildTransientScriptAsset(state.targetScript, state.finalAsset)
      return {
        savedAsset: serializeAsset(transientAsset),
        steps: ['Save Asset Node: returned transient edited script for review'],
      }
    }

    const savedAsset = await Asset.create({
      projectId: state.projectId,
      name: state.finalAsset.name,
      type: 'script',
      data: state.finalAsset.data,
    })

    return {
      savedAsset: serializeAsset(savedAsset.toObject()),
      steps: ['Save Asset Node: persisted generated script to MongoDB'],
    }
  }

  const graph = new StateGraph(GenerationState)
    .addNode('intent_classifier', intentClassifierNode)
    .addNode('asset_type_router', assetTypeRouterNode)
    .addNode('task_planner', taskPlannerNode)
    .addNode('tool_selector', toolSelectorNode)
    .addNode('tool_execution', toolExecutionNode)
    .addNode('validator', validatorNode)
    .addNode('formatter', formatterNode)
    .addNode('save_asset_node', saveAssetNode)
    .addEdge(START, 'intent_classifier')
    .addEdge('intent_classifier', 'asset_type_router')
    .addConditionalEdges('asset_type_router', routeAssetType, {
      task_planner: 'task_planner',
      formatter: 'formatter',
    })
    .addEdge('task_planner', 'tool_selector')
    .addEdge('tool_selector', 'tool_execution')
    .addEdge('tool_execution', 'validator')
    .addConditionalEdges('validator', routeValidation, {
      tool_selector: 'tool_selector',
      formatter: 'formatter',
    })
    .addEdge('formatter', 'save_asset_node')
    .addEdge('save_asset_node', END)
    .compile()

  return async function runAssetGenerationGraph(input) {
    const result = await graph.invoke({
      ...input,
      retryCount: 0,
      steps: [],
    })

    if (result.finalError) {
      const error = new Error(result.finalError)
      error.status = result.assetRoute === 'unsupported' ? 400 : 422
      throw error
    }

    return {
      asset: result.savedAsset,
      resultSummary: result.finalAsset?.resultSummary || result.resultSummary || 'Generated script.',
      steps: result.steps,
    }
  }
}

function routeAssetType(state) {
  return state.assetRoute === 'script' ? 'task_planner' : 'formatter'
}

function routeValidation(state) {
  return state.validation?.status === 'retry' ? 'tool_selector' : 'formatter'
}

function buildScriptGeneratorDescription(state) {
  const sections = [
    `Mode: ${state.mode}`,
    `Intent: ${state.intent}`,
    `Prompt: ${state.prompt}`,
    `Project: ${state.projectContext?.name || 'Untitled Project'}`,
  ]

  if (state.projectContext?.description) {
    sections.push(`Project Description: ${state.projectContext.description}`)
  }

  if (state.targetScript?.content) {
    sections.push(`Target Script Name: ${state.targetScript.name}`)
    sections.push(`Target Script Type: ${state.targetScript.scriptType || 'server'}`)
    sections.push(`Existing Script:\n${state.targetScript.content}`)
  }

  if (Array.isArray(state.contextScripts) && state.contextScripts.length > 0) {
    sections.push(`Context Scripts:\n${state.contextScripts.map(formatContextScript).join('\n\n')}`)
  }

  if (Array.isArray(state.taskPlan?.validationFocus)) {
    sections.push(`Validation Focus:\n- ${state.taskPlan.validationFocus.join('\n- ')}`)
  }

  sections.push('Return only the Lua script content.')

  return sections.join('\n\n')
}

function formatContextScript(script) {
  return [
    `Name: ${script.name}`,
    `Type: ${script.scriptType || 'server'}`,
    `Code:\n${script.content}`,
  ].join('\n')
}

function validateGeneratedScript(state) {
  if (state.assetRoute !== 'script') {
    return {
      status: 'failed',
      error: `${state.assetType} generation is not implemented in the LangGraph workflow yet.`,
    }
  }

  const code = typeof state.generatedCode === 'string' ? state.generatedCode.trim() : ''
  const issues = []

  if (!code) {
    issues.push('The model returned an empty script.')
  }

  if (code.includes('```')) {
    issues.push('The script contains markdown fences instead of raw Lua code.')
  }

  if (
    /\b(import|export|const|let|console\.log|document\.|window\.|addEventListener)\b/.test(code)
    || /=>/.test(code)
    || /\bfunction\s+\w+\s*\([^)]*\)\s*\{/.test(code)
  ) {
    issues.push('The script appears to contain JavaScript instead of Lua.')
  }

  if (!/\b(local|function|return|if|for|while|repeat|task\.|game\.|workspace\.)\b/.test(code)) {
    issues.push('The output does not look like executable Roblox Lua.')
  }

  if (
    state.mode === 'edit-script'
    && state.targetScript?.content
    && code === state.targetScript.content.trim()
  ) {
    issues.push('The revised script is identical to the original script.')
  }

  if (issues.length === 0) {
    return {
      status: 'passed',
    }
  }

  if ((state.retryCount || 0) < 1) {
    return {
      status: 'retry',
      error: issues.join(' '),
    }
  }

  return {
    status: 'failed',
    error: issues.join(' '),
  }
}

async function requestStructuredJson({ apiKey, model, systemInstructions, userPayload, temperature }) {
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: systemInstructions.join(' '),
        },
        {
          role: 'user',
          content: JSON.stringify(userPayload),
        },
      ],
    }),
  })

  const payload = await response.json()

  if (!response.ok) {
    const error = new Error(payload.error?.message || 'OpenAI request failed')
    error.status = response.status
    throw error
  }

  const content = payload.choices?.[0]?.message?.content
  const parsed = safelyParseJson(content)

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('OpenAI response did not contain valid JSON')
  }

  return parsed
}

function safelyParseJson(content) {
  if (typeof content !== 'string') {
    return null
  }

  try {
    return JSON.parse(content)
  } catch (_error) {
    const match = content.match(/\{[\s\S]*\}/)
    if (!match) {
      return null
    }

    try {
      return JSON.parse(match[0])
    } catch (_nestedError) {
      return null
    }
  }
}

function normalizeLuaCode(value) {
  if (typeof value !== 'string') {
    return ''
  }

  return value
    .replace(/^```(?:lua)?\s*/i, '')
    .replace(/```$/i, '')
    .trim()
}

function normalizeScriptName(value, fallback = 'GeneratedScript') {
  const rawValue = typeof value === 'string' ? value : ''
  const withoutExtension = rawValue.replace(/\.lua$/i, '').trim()
  const segments = withoutExtension
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)

  const normalized = segments.length > 0
    ? segments.map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1)).join('')
    : ''

  if (normalized) {
    return normalized
  }

  return fallback
}